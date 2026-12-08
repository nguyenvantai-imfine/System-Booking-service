import json
import logging
from datetime import datetime
from typing import Optional, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from sqlalchemy import desc, func
from fastapi import HTTPException, status

from src.models.thong_bao import ThongBaoModel
from src.models.noi_dung_thong_bao import NoiDungThongBaoModel
from src.schemas.notification_schema import SendNotificationRequest
from src.core.templates import (
    escape_html,
    render_booking_confirmed_email,
    render_booking_cancelled_email,
    render_otp_email,
    render_payment_success_email,
)
from src.core.email_sender import (
    SMTP_RECIPIENT_REJECTED_PERMANENTLY,
    email_sender,
)
from src.core.database import SessionLocal
from src.services.database_errors import handle_database_errors

logger = logging.getLogger(__name__)


class TransientNotificationError(Exception):
    """Raised when a message should be retried by the RabbitMQ consumer."""


class NotificationService:
    @staticmethod
    @handle_database_errors("Không thể tạo thông báo")
    def send_notification(
        db: Session,
        req: SendNotificationRequest,
        event_key: Optional[str] = None,
    ) -> ThongBaoModel:
        """Tạo thông báo trong ứng dụng và gửi Email khi được yêu cầu."""
        loai = req.loai_thong_bao.upper()
        du_lieu = req.du_lieu or {}
        kenh_gui = req.kenh_gui.upper()
        if event_key is not None and (
            len(event_key) != 64
            or any(character not in "0123456789abcdef" for character in event_key)
        ):
            raise ValueError("Notification event key is invalid.")
        if kenh_gui not in {"EMAIL", "IN_APP"}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Kênh thông báo chỉ hỗ trợ EMAIL hoặc IN_APP.",
            )
        if req.ma_booking and "ma_booking" not in du_lieu:
            du_lieu["ma_booking"] = req.ma_booking

        # 1. Render Template theo loại thông báo
        if loai == "BOOKING_CONFIRMED":
            subject, html_content, text_content = render_booking_confirmed_email(du_lieu)
        elif loai == "PAYMENT_SUCCESS":
            subject, html_content, text_content = render_payment_success_email(du_lieu)
        elif loai == "BOOKING_CANCELLED":
            subject, html_content, text_content = render_booking_cancelled_email(du_lieu)
        elif loai in ("OTP", "OTP_VERIFICATION", "NOTIFICATION.OTP.GENERATED"):
            loai = "OTP"
            subject, html_content, text_content = render_otp_email(du_lieu)
        else:
            custom_title = str(du_lieu.get("title", "")).strip()
            subject = custom_title or f"Thông báo từ hệ thống đặt phòng: {loai}"
            message = str(du_lieu.get("message", "Thông báo từ hệ thống"))
            html_content = f"<p>{escape_html(message)}</p>"
            text_content = message

        thong_bao = None
        if event_key:
            thong_bao = (
                db.query(ThongBaoModel)
                .filter(ThongBaoModel.event_key == event_key)
                .with_hint(ThongBaoModel, "WITH (UPDLOCK, HOLDLOCK)", dialect_name="mssql")
                .first()
            )
            if thong_bao is not None and thong_bao.trang_thai == "SENT":
                return thong_bao

        if thong_bao is None:
            thong_bao = ThongBaoModel(
                id_tai_khoan=req.id_tai_khoan,
                loai_thong_bao=loai,
                kenh_gui=kenh_gui,
                nguoi_nhan=req.nguoi_nhan,
                trang_thai="PENDING",
                ma_booking=req.ma_booking or du_lieu.get("ma_booking"),
                event_key=event_key,
                ngay_tao=datetime.utcnow(),
            )
            db.add(thong_bao)
        else:
            thong_bao.id_tai_khoan = req.id_tai_khoan
            thong_bao.loai_thong_bao = loai
            thong_bao.kenh_gui = kenh_gui
            thong_bao.nguoi_nhan = req.nguoi_nhan
            thong_bao.trang_thai = "PENDING"
            thong_bao.ma_booking = req.ma_booking or du_lieu.get("ma_booking")
            thong_bao.ghi_chu_loi = None
            thong_bao.ngay_gui = None

        try:
            db.flush()
        except IntegrityError:
            if event_key:
                db.rollback()
                existing = (
                    db.query(ThongBaoModel)
                    .filter(ThongBaoModel.event_key == event_key)
                    .first()
                )
                if existing is not None:
                    return existing
            raise

        # 3. Tạo bản ghi NoiDungThongBao (Che mã OTP trước khi lưu trữ lâu dài trong CSDL)
        saved_subject = subject
        saved_html = html_content
        saved_text = text_content
        saved_du_lieu = dict(du_lieu)

        if loai == "OTP":
            otp_val = str(du_lieu.get("otp_code", ""))
            if otp_val:
                masked_otp = f"{otp_val[:2]}****" if len(otp_val) >= 2 else "******"
                saved_subject = saved_subject.replace(otp_val, masked_otp)
                saved_html = saved_html.replace(otp_val, masked_otp)
                if saved_text:
                    saved_text = saved_text.replace(otp_val, masked_otp)
                # Che OTP trong toàn bộ các trường của saved_du_lieu
                for k, v in list(saved_du_lieu.items()):
                    if isinstance(v, str) and otp_val in v:
                        saved_du_lieu[k] = v.replace(otp_val, masked_otp)
                    elif k == "otp_code":
                        saved_du_lieu[k] = masked_otp
            else:
                saved_subject = "🔐 Mã OTP xác thực giao dịch thanh toán (Đã bảo mật)"

        noi_dung = thong_bao.noi_dung
        if noi_dung is None:
            noi_dung = NoiDungThongBaoModel(
                id_thong_bao=thong_bao.id_thong_bao,
                tieu_de=saved_subject,
                noi_dung_html=saved_html,
                noi_dung_text=saved_text,
                du_lieu_dinh_kem=json.dumps(saved_du_lieu, ensure_ascii=False),
            )
            db.add(noi_dung)
        else:
            noi_dung.tieu_de = saved_subject
            noi_dung.noi_dung_html = saved_html
            noi_dung.noi_dung_text = saved_text
            noi_dung.du_lieu_dinh_kem = json.dumps(
                saved_du_lieu,
                ensure_ascii=False,
            )

        # Keep the unique insert / row lock until delivery and status commit.
        # Concurrent consumers cannot both observe a committed PENDING row and send.
        # SMTP and SQL are not atomic: a crash after SMTP acceptance still needs review.
        if kenh_gui == "EMAIL" and not event_key:
            db.commit()
            db.refresh(thong_bao)

        # 4. Gửi email
        if kenh_gui == "EMAIL":
            success, msg = email_sender.send_email(
                to_email=req.nguoi_nhan,
                subject=subject,
                html_content=html_content,
                text_content=text_content,
            )
            if success:
                thong_bao.trang_thai = "SENT"
                thong_bao.ngay_gui = datetime.utcnow()
            else:
                thong_bao.trang_thai = "FAILED"
                thong_bao.ghi_chu_loi = msg
        else:
            thong_bao.trang_thai = "SENT"
            thong_bao.ngay_gui = datetime.utcnow()

        db.commit()
        db.refresh(thong_bao)
        return thong_bao

    @classmethod
    def send_otp_notification(cls, db: Session, payload: Dict[str, Any]) -> ThongBaoModel:
        """Hàm chuyên biệt xử lý sự kiện gửi email OTP"""
        email = payload.get("email") or payload.get("nguoi_nhan")
        if not isinstance(email, str) or not email.strip():
            raise ValueError("Sự kiện OTP thiếu email người nhận.")
        req = SendNotificationRequest(
            loai_thong_bao="OTP",
            nguoi_nhan=email.strip(),
            kenh_gui="EMAIL",
            id_tai_khoan=payload.get("id_tai_khoan"),
            ma_booking=payload.get("ma_booking"),
            du_lieu=payload,
        )
        return cls.send_notification(db, req)

    @classmethod
    def handle_message_queue_event(cls, queue_name: str, payload: Dict[str, Any]):
        """Xử lý sự kiện từ RabbitMQ Consumer trong thread nền"""
        db = SessionLocal()
        try:
            event_key = payload.pop("_notification_event_key", None)
            loai_map = {
                "notification.booking.confirmed": "BOOKING_CONFIRMED",
                "notification.payment.success": "PAYMENT_SUCCESS",
                "notification.booking.cancelled": "BOOKING_CANCELLED",
                "notification.otp.generated": "OTP",
            }
            loai_thong_bao = loai_map.get(queue_name, "SYSTEM")

            email = payload.get("email") or payload.get("nguoi_nhan")
            if not email:
                khach_o = payload.get("khach_o")
                if isinstance(khach_o, dict):
                    email = khach_o.get("email")

            if not isinstance(email, str) or not email.strip():
                raise ValueError(
                    f"Sự kiện {queue_name} thiếu email hoặc nguoi_nhan hợp lệ."
                )

            req = SendNotificationRequest(
                loai_thong_bao=loai_thong_bao,
                nguoi_nhan=email.strip(),
                kenh_gui="EMAIL",
                id_tai_khoan=payload.get("id_tai_khoan"),
                ma_booking=payload.get("ma_booking"),
                du_lieu=payload,
            )
            thong_bao = cls.send_notification(
                db,
                req,
                event_key=event_key,
            )
            if thong_bao.trang_thai == "FAILED":
                if thong_bao.ghi_chu_loi == SMTP_RECIPIENT_REJECTED_PERMANENTLY:
                    raise ValueError("SMTP recipient was permanently rejected.")
                raise TransientNotificationError(
                    "Notification delivery failed and should be retried."
                )
            cid = payload.get("correlation_id") or "UNKNOWN"
            logger.info(
                "Notification event processed; id=%s status=%s correlation_id=%s",
                thong_bao.id_thong_bao,
                thong_bao.trang_thai,
                cid,
            )
        except Exception as exc:
            logger.error(
                "Error handling notification event; queue=%s error_type=%s",
                queue_name,
                type(exc).__name__,
            )
            db.rollback()
            raise
        finally:
            db.close()

    @staticmethod
    @handle_database_errors("Không thể truy vấn thông báo")
    def get_notifications(
        db: Session,
        user_id: Optional[int],
        status: Optional[str] = None,
        notification_type: Optional[str] = None,
        recipient: Optional[str] = None,
        booking_code: Optional[str] = None,
        page: int = 1,
        page_size: int = 15,
    ) -> tuple[list[ThongBaoModel], int]:
        query = db.query(ThongBaoModel)
        if user_id is not None:
            query = query.filter(ThongBaoModel.id_tai_khoan == user_id)
        if status and status.upper() != "ALL":
            query = query.filter(ThongBaoModel.trang_thai == status.upper())
        if notification_type and notification_type.upper() != "ALL":
            query = query.filter(ThongBaoModel.loai_thong_bao == notification_type.upper())
        if recipient:
            query = query.filter(ThongBaoModel.nguoi_nhan.like(f"%{recipient.strip()}%"))
        if booking_code:
            query = query.filter(ThongBaoModel.ma_booking.like(f"%{booking_code.strip()}%"))

        total = query.count()
        items = (
            query.order_by(desc(ThongBaoModel.id_thong_bao))
            .offset((page - 1) * page_size)
            .limit(page_size)
            .all()
        )
        return items, total

    @staticmethod
    @handle_database_errors("Không thể truy vấn thông báo")
    def get_notification_by_id(
        db: Session, id_thong_bao: int, user_id: Optional[int]
    ) -> Optional[ThongBaoModel]:
        query = db.query(ThongBaoModel).filter(
            ThongBaoModel.id_thong_bao == id_thong_bao
        )
        if user_id is not None:
            query = query.filter(ThongBaoModel.id_tai_khoan == user_id)
        return query.first()

    @staticmethod
    @handle_database_errors("Không thể truy vấn thống kê thông báo")
    def get_stats(db: Session, user_id: int) -> Dict[str, int]:
        user_filter = ThongBaoModel.id_tai_khoan == user_id
        total = db.query(func.count(ThongBaoModel.id_thong_bao)).filter(user_filter).scalar() or 0
        sent = db.query(func.count(ThongBaoModel.id_thong_bao)).filter(user_filter, ThongBaoModel.trang_thai == "SENT").scalar() or 0
        failed = db.query(func.count(ThongBaoModel.id_thong_bao)).filter(user_filter, ThongBaoModel.trang_thai == "FAILED").scalar() or 0
        pending = db.query(func.count(ThongBaoModel.id_thong_bao)).filter(user_filter, ThongBaoModel.trang_thai == "PENDING").scalar() or 0
        return {
            "total_notifications": total,
            "sent_count": sent,
            "failed_count": failed,
            "pending_count": pending,
        }

    @staticmethod
    @handle_database_errors("Không thể cập nhật thông báo")
    def mark_as_read(
        db: Session, id_thong_bao: int, user_id: int
    ) -> Optional[ThongBaoModel]:
        notification = (
            db.query(ThongBaoModel)
            .filter(
                ThongBaoModel.id_thong_bao == id_thong_bao,
                ThongBaoModel.id_tai_khoan == user_id,
            )
            .first()
        )
        if notification is None:
            return None
        notification.is_read = True
        db.commit()
        db.refresh(notification)
        return notification

    @staticmethod
    @handle_database_errors("Không thể xóa thông báo")
    def delete_notification(db: Session, id_thong_bao: int, user_id: int) -> bool:
        notification = (
            db.query(ThongBaoModel)
            .filter(
                ThongBaoModel.id_thong_bao == id_thong_bao,
                ThongBaoModel.id_tai_khoan == user_id,
            )
            .first()
        )
        if notification is None:
            return False
        db.delete(notification)
        db.commit()
        return True
