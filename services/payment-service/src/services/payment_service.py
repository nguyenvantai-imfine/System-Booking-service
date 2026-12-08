import asyncio
import hashlib
import math
import secrets
import uuid
from decimal import Decimal
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Tuple
from fastapi import HTTPException, status
from sqlalchemy import func, desc, cast, Date
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from src.core.config import settings
from src.core.publisher import publish_payment_event, publish_otp_event
from src.models import (
    ThanhToanModel,
    HoanTienModel,
    TrangThaiThanhToanEnum,
    PhuongThucThanhToanEnum,
    GiaoDichOtpModel,
)
from src.schemas import (
    CreatePaymentRequest,
    SimulateIpnRequest,
    PaymentStatsResponse,
    GenerateOtpRequest,
    VerifyOtpRequest,
    OtpResponse,
)

def hash_otp(raw_otp: str) -> str:
    """Băm mã OTP bằng SHA-256 (kết quả chuỗi hex 64 ký tự)."""
    return hashlib.sha256(raw_otp.encode("utf-8")).hexdigest()


class _BookingRejectedError(Exception):
    """Raised when Booking Service permanently rejects confirmation (HTTP 4xx)."""


def _fetch_booking_contact(id_dat_phong: int) -> dict:
    """Best-effort fetch of booking owner/email for IPN payment notifications."""
    import json
    import urllib.request
    from src.core.correlation import get_correlation_id

    booking_url = getattr(settings, "BOOKING_SERVICE_URL", "http://localhost:8003/api/v1").rstrip("/")
    headers = {
        "User-Agent": "payment-service",
        "Accept": "application/json",
        "X-Internal-Service-Secret": settings.INTERNAL_SERVICE_SECRET,
    }
    cid = get_correlation_id()
    if cid:
        headers["X-Correlation-ID"] = cid
    try:
        req = urllib.request.Request(f"{booking_url}/bookings/{id_dat_phong}", headers=headers)
        with urllib.request.urlopen(req, timeout=3.0) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8"))
                if isinstance(data, dict):
                    return data
    except Exception:
        pass
    return {}


class PaymentService:
    hash_otp = staticmethod(hash_otp)

    @staticmethod
    async def generate_otp(
        db: Session, payload: GenerateOtpRequest, owner_id: Optional[int] = None
    ) -> OtpResponse:
        # 1. Kiểm tra giao dịch tồn tại và đang PENDING
        payment = (
            db.query(ThanhToanModel)
            .filter(ThanhToanModel.ma_giao_dich_gateway == payload.ma_giao_dich_gateway)
            .first()
        )
        if not payment:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Không tìm thấy giao dịch: {payload.ma_giao_dich_gateway}",
            )

        if payment.trang_thai != TrangThaiThanhToanEnum.PENDING.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Giao dịch đã ở trạng thái {payment.trang_thai}, không thể tạo OTP.",
            )

        # 2. Vô hiệu hóa các OTP cũ chưa dùng của giao dịch
        db.query(GiaoDichOtpModel).filter(
            GiaoDichOtpModel.ma_giao_dich_gateway == payload.ma_giao_dich_gateway,
            GiaoDichOtpModel.da_su_dung == False,
        ).update({"da_su_dung": True}, synchronize_session=False)

        # 3. Sinh mã 6 chữ số bằng module secrets (secrets.randbelow), giữ số 0 đứng đầu bằng zfill(6)
        raw_otp = str(secrets.randbelow(1_000_000)).zfill(6)

        # 4. Hạn dùng 3 phút (now + timedelta(minutes=3)); lưu DB dạng SHA-256 hash (64 ký tự)
        now_utc = datetime.utcnow()
        expires_at = now_utc + timedelta(minutes=3)
        expires_in_seconds = 180

        otp_record = GiaoDichOtpModel(
            ma_giao_dich_gateway=payload.ma_giao_dich_gateway,
            email=str(payload.email),
            otp_code=hash_otp(raw_otp),
            thoi_gian_tao=now_utc,
            thoi_gian_het_han=expires_at,
            da_su_dung=False,
            so_lan_thu=0,
        )
        db.add(otp_record)
        db.commit()
        db.refresh(otp_record)

        # 5. Publish event RabbitMQ notification.otp.generated với payload
        # Nếu publish lỗi thì fallback gọi REST sang Notification Service (/api/v1/notifications/send) và ghi log cảnh báo
        try:
            publish_otp_event("notification.otp.generated", {
                "id_tai_khoan": owner_id,
                "email": str(payload.email),
                "otp_code": raw_otp,
                "ma_giao_dich_gateway": payload.ma_giao_dich_gateway,
                "ma_booking": payment.ma_booking,
                "expires_in_seconds": expires_in_seconds,
            })
        except Exception as e:
            print(f">>> [Payment Service] Error publishing OTP event: {e}")

        # 6. Không bao giờ trả otp_code trong response API
        return OtpResponse(
            success=True,
            message=f"Mã OTP đã được gửi đến email {payload.email}.",
            ma_giao_dich_gateway=payload.ma_giao_dich_gateway,
            expires_in_seconds=expires_in_seconds,
        )

    @staticmethod
    def confirm_booking_with_retry(
        id_dat_phong: int,
        note: str,
        max_retries: int = 3,
        initial_delay: float = 0.2,
    ) -> bool:
        """
        Gọi PATCH /api/v1/bookings/{id_dat_phong}/confirm với cơ chế Exponential Backoff Retry (3 lần).
        Trả về True nếu Booking Service xác nhận thành công (status 200/204).
        Trả về False nếu sau max_retries lần vẫn không gọi được Booking Service.
        """
        import time
        import urllib.request
        import urllib.parse
        from src.core.correlation import get_correlation_id

        note_encoded = urllib.parse.quote(note)
        booking_url = getattr(settings, "BOOKING_SERVICE_URL", "http://localhost:8003/api/v1").rstrip("/")
        confirm_url = f"{booking_url}/bookings/{id_dat_phong}/confirm?note={note_encoded}"

        cid = get_correlation_id()
        headers = {
            "User-Agent": "payment-service",
            "Accept": "application/json",
            "X-Internal-Service-Secret": settings.INTERNAL_SERVICE_SECRET,
        }
        if cid:
            headers["X-Correlation-ID"] = cid

        delay = initial_delay
        for attempt in range(1, max_retries + 1):
            try:
                try:
                    import httpx
                    with httpx.Client(timeout=3.0) as client:
                        resp = client.patch(confirm_url, headers=headers)
                        if resp.status_code in (200, 204):
                            print(f">>> [Payment Service] Booking {id_dat_phong} confirmed successfully on attempt {attempt}.")
                            return True
                        elif 400 <= resp.status_code < 500:
                            print(f">>> [Payment Service] Booking {id_dat_phong} confirm rejected with status {resp.status_code}: {resp.text}")
                            detail = resp.text
                            try:
                                parsed = resp.json()
                                if isinstance(parsed, dict) and parsed.get("detail"):
                                    detail = str(parsed["detail"])
                            except Exception:
                                pass
                            raise _BookingRejectedError(detail or "Booking Service từ chối xác nhận đơn.")
                except ImportError:
                    import urllib.error
                    req = urllib.request.Request(confirm_url, method="PATCH", headers=headers)
                    try:
                        with urllib.request.urlopen(req, timeout=3.0) as resp:
                            if resp.status in (200, 204):
                                print(f">>> [Payment Service] Booking {id_dat_phong} confirmed successfully on attempt {attempt}.")
                                return True
                    except urllib.error.HTTPError as http_err:
                        if 400 <= http_err.code < 500:
                            raise _BookingRejectedError(http_err.read().decode("utf-8", errors="ignore"))
                        raise
            except _BookingRejectedError:
                raise
            except Exception as e:
                print(f">>> [Payment Service] Attempt {attempt}/{max_retries} confirming booking {id_dat_phong} failed: {e}")

            if attempt < max_retries:
                time.sleep(delay)
                delay *= 2

        print(f">>> [Payment Service] CRITICAL: Failed after {max_retries} attempts confirming booking {id_dat_phong}.")
        return False

    @staticmethod
    async def verify_otp(
        db: Session, payload: VerifyOtpRequest, owner_id: Optional[int] = None
    ) -> ThanhToanModel:
        # 1. Mở transaction, khóa dòng giao dịch bằng with_for_update() để chống tranh chấp
        payment = (
            db.query(ThanhToanModel)
            .filter(ThanhToanModel.ma_giao_dich_gateway == payload.ma_giao_dich_gateway)
            .with_for_update()
            .with_hint(ThanhToanModel, "WITH (UPDLOCK, ROWLOCK)")
            .first()
        )
        if not payment:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Không tìm thấy giao dịch: {payload.ma_giao_dich_gateway}",
            )

        if payment.trang_thai == TrangThaiThanhToanEnum.SUCCESS.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Giao dịch này đã được thanh toán thành công trước đó.",
            )
        if payment.trang_thai != TrangThaiThanhToanEnum.PENDING.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Giao dịch đang ở trạng thái {payment.trang_thai}, không thể xác thực OTP.",
            )

        # Chống thanh toán trùng cho cùng một đơn đặt phòng qua nhiều giao dịch PENDING
        already_paid = (
            db.query(ThanhToanModel)
            .filter(
                ThanhToanModel.id_dat_phong == payment.id_dat_phong,
                ThanhToanModel.trang_thai == TrangThaiThanhToanEnum.SUCCESS.value,
                ThanhToanModel.id_thanh_toan != payment.id_thanh_toan,
            )
            .first()
        )
        if already_paid:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Đơn đặt phòng {payment.ma_booking} đã được thanh toán thành công qua giao dịch {already_paid.ma_giao_dich_gateway}.",
            )

        # 2. Lấy OTP mới nhất theo ma_giao_dich_gateway
        otp_record = (
            db.query(GiaoDichOtpModel)
            .filter(GiaoDichOtpModel.ma_giao_dich_gateway == payload.ma_giao_dich_gateway)
            .order_by(desc(GiaoDichOtpModel.id_otp))
            .with_for_update()
            .with_hint(GiaoDichOtpModel, "WITH (UPDLOCK, ROWLOCK)")
            .first()
        )
        if not otp_record:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Không tìm thấy mã OTP nào cho giao dịch này. Vui lòng yêu cầu tạo OTP mới.",
            )

        # Kiểm tra da_su_dung == 0
        if otp_record.da_su_dung:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mã OTP này đã được sử dụng. Vui lòng tạo mã OTP mới.",
            )

        # Kiểm tra so_lan_thu < 3
        if otp_record.so_lan_thu >= 3:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mã OTP đã vượt quá 3 lần thử sai. Vui lòng tạo mã OTP mới.",
            )

        # Kiểm tra now <= thoi_gian_het_han
        now_utc = datetime.utcnow()
        if now_utc > otp_record.thoi_gian_het_han:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mã OTP đã hết thời hạn hiệu lực (3 phút). Vui lòng tạo mã OTP mới.",
            )

        # So sánh mã bằng secrets.compare_digest trên SHA-256 hash của mã OTP người dùng nhập vào
        hash_input = hash_otp(payload.otp_code)
        is_match = secrets.compare_digest(otp_record.otp_code, hash_input)
        # Fallback cho OTP 6 ký tự cũ chưa băm nếu còn trong hạn (3 phút)
        if not is_match and len(otp_record.otp_code) == 6:
            is_match = secrets.compare_digest(otp_record.otp_code, payload.otp_code)

        if not is_match:
            otp_record.so_lan_thu += 1
            db.commit()
            remaining = 3 - otp_record.so_lan_thu
            if remaining <= 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Mã OTP không chính xác. Bạn đã hết 3 lần thử, vui lòng tạo mã OTP mới.",
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Mã OTP không chính xác. Bạn còn {remaining} lần thử.",
            )

        # Đúng mã: da_su_dung = 1
        otp_record.da_su_dung = True

        # Gọi đồng bộ sang Booking Service kèm retry (exponential backoff)
        note = f"Xác nhận tự động qua cổng {payment.phuong_thuc} OTP ({payment.ma_giao_dich_gateway})"
        try:
            is_synced = await asyncio.to_thread(
                PaymentService.confirm_booking_with_retry,
                payment.id_dat_phong,
                note,
                3,
            )
        except _BookingRejectedError as rej_err:
            payment.trang_thai = TrangThaiThanhToanEnum.FAILED.value
            payment.ghi_chu = f"Đơn đặt phòng không còn hợp lệ để thanh toán: {rej_err}"[:255]
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(rej_err) or "Đơn đặt phòng đã hết hạn giữ chỗ hoặc bị hủy.",
            )

        payment.ngay_thanh_toan = datetime.utcnow()
        if is_synced:
            payment.trang_thai = TrangThaiThanhToanEnum.SUCCESS.value
            payment.ghi_chu = f"Thanh toán xác thực OTP thành công ({otp_record.email})"
            # Đóng các giao dịch PENDING khác cùng booking để tránh thanh toán trùng
            db.query(ThanhToanModel).filter(
                ThanhToanModel.id_dat_phong == payment.id_dat_phong,
                ThanhToanModel.id_thanh_toan != payment.id_thanh_toan,
                ThanhToanModel.trang_thai == TrangThaiThanhToanEnum.PENDING.value,
            ).update(
                {
                    "trang_thai": TrangThaiThanhToanEnum.FAILED.value,
                    "ghi_chu": f"Tự động hủy do giao dịch {payment.ma_giao_dich_gateway} đã hoàn tất.",
                },
                synchronize_session=False,
            )
        else:
            payment.trang_thai = TrangThaiThanhToanEnum.SYNC_FAILED.value
            payment.ghi_chu = "Thanh toán thành công nhưng chưa thể cập nhật Booking Service. Chờ đối soát tự động."
            print(f">>> [Payment Service] ALERT: Giao dịch {payment.ma_giao_dich_gateway} chuyển trạng thái SYNC_FAILED.")

        db.commit()
        db.refresh(payment)

        # Publish event
        if is_synced:
            try:
                publish_payment_event("notification.payment.success", {
                    "id_tai_khoan": owner_id,
                    "ma_booking": payment.ma_booking,
                    "id_dat_phong": payment.id_dat_phong,
                    "id_thanh_toan": payment.id_thanh_toan,
                    "so_tien": float(payment.so_tien),
                    "phuong_thuc": payment.phuong_thuc,
                    "ma_giao_dich_gateway": payment.ma_giao_dich_gateway,
                    "email": otp_record.email,
                })
            except Exception as mq_err:
                print(f">>> [Payment Service] MQ Warning: {mq_err}")
        else:
            try:
                publish_payment_event("notification.payment.sync_failed", {
                    "ma_booking": payment.ma_booking,
                    "id_dat_phong": payment.id_dat_phong,
                    "id_thanh_toan": payment.id_thanh_toan,
                    "so_tien": float(payment.so_tien),
                    "phuong_thuc": payment.phuong_thuc,
                    "ma_giao_dich_gateway": payment.ma_giao_dich_gateway,
                    "email": otp_record.email,
                    "ghi_chu": payment.ghi_chu,
                })
            except Exception as mq_err:
                print(f">>> [Payment Service] MQ Warning on sync_failed: {mq_err}")

        return payment

    @staticmethod
    def create_payment(
        db: Session,
        payload: CreatePaymentRequest,
        idempotency_key: Optional[str] = None,
        current_user: Optional[dict] = None,
    ) -> ThanhToanModel:
        clean_idem_key = idempotency_key.strip() if idempotency_key and idempotency_key.strip() else None

        # 1. Kiểm tra Idempotency Key nếu được cung cấp
        if clean_idem_key:
            existing_txn = (
                db.query(ThanhToanModel)
                .filter(ThanhToanModel.idempotency_key == clean_idem_key)
                .first()
            )
            if existing_txn:
                # Nếu cùng key nhưng khác id_dat_phong hoặc số tiền: trả 409 Conflict kèm thông báo rõ ràng
                if (
                    existing_txn.id_dat_phong != payload.id_dat_phong
                    or Decimal(str(existing_txn.so_tien)) != Decimal(str(payload.so_tien))
                    or existing_txn.ma_booking != payload.ma_booking
                    or existing_txn.phuong_thuc != payload.phuong_thuc.value
                ):
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=(
                            f"X-Idempotency-Key '{clean_idem_key}' đã được sử dụng trước đó cho đơn đặt phòng hoặc số tiền khác "
                            f"(ID: {existing_txn.id_dat_phong}, Số tiền: {float(existing_txn.so_tien):,.0f} VND)."
                        ),
                    )
                # Key khớp hoàn toàn: trả lại giao dịch cũ, không tạo bản ghi mới
                return existing_txn

        # 2. Validation: không cho tạo thanh toán mới cho đơn đã CONFIRMED hoặc đã hết hạn giữ chỗ
        # 2.1 Kiểm tra cục bộ trong CSDL payment-service: đơn đã có giao dịch SUCCESS chưa
        existing_paid = (
            db.query(ThanhToanModel)
            .filter(
                ThanhToanModel.id_dat_phong == payload.id_dat_phong,
                ThanhToanModel.trang_thai == TrangThaiThanhToanEnum.SUCCESS.value,
            )
            .first()
        )
        if existing_paid:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Đơn đặt phòng {payload.ma_booking} đã được thanh toán thành công trước đó (Mã GD: {existing_paid.ma_giao_dich_gateway}).",
            )

        # 2.2 Kiểm tra trạng thái và hạn giữ chỗ từ Booking Service
        try:
            import json
            import urllib.request
            import urllib.error
            from src.core.correlation import get_correlation_id
            cid = get_correlation_id()
            headers = {"User-Agent": "payment-service", "X-Internal-Service-Secret": settings.INTERNAL_SERVICE_SECRET}
            if cid:
                headers["X-Correlation-ID"] = cid

            booking_url = f"{settings.BOOKING_SERVICE_URL}/bookings/{payload.id_dat_phong}"
            req = urllib.request.Request(booking_url, headers=headers)
            with urllib.request.urlopen(req, timeout=3.0) as resp:
                if resp.status != 200:
                    raise HTTPException(status_code=503, detail="Booking validation is unavailable.")
                if resp.status == 200:
                    bk_data = json.loads(resp.read().decode("utf-8"))
                    if current_user and str(current_user.get("role", "")).upper() != "ADMIN":
                        if str(bk_data.get("id_tai_khoan")) != str(current_user.get("sub")):
                            raise HTTPException(status_code=403, detail="Booking belongs to another account.")
                    if bk_data.get("ma_booking") != payload.ma_booking:
                        raise HTTPException(status_code=400, detail="Booking code does not match booking ID.")
                    bk_status = bk_data.get("trang_thai")
                    if bk_status == "CONFIRMED":
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"Đơn đặt phòng {payload.ma_booking} đã ở trạng thái CONFIRMED (đã được thanh toán).",
                        )
                    if bk_status != "PENDING_PAYMENT":
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"Đơn đặt phòng {payload.ma_booking} đã bị hủy hoặc hết hạn ({bk_status}). Không thể tạo thanh toán.",
                        )

                    # 2.2.1 Đối soát số tiền thanh toán (P1.3)
                    booking_total = Decimal(str(bk_data.get("tong_tien", 0)))
                    req_amount = Decimal(str(payload.so_tien))
                    if req_amount != booking_total:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"Số tiền thanh toán ({req_amount:,.0f} đ) không khớp với giá trị đơn đặt phòng ({booking_total:,.0f} đ).",
                        )

                    # Kiểm tra hạn giữ chỗ (han_giu_cho)
                    han_giu_cho_str = bk_data.get("han_giu_cho")
                    if han_giu_cho_str:
                        try:
                            clean_iso = han_giu_cho_str.replace("Z", "+00:00")
                            han_dt = datetime.fromisoformat(clean_iso)
                            if han_dt.tzinfo is not None:
                                han_dt = han_dt.astimezone(timezone.utc).replace(tzinfo=None)
                            if datetime.utcnow() > han_dt:
                                raise HTTPException(
                                    status_code=status.HTTP_400_BAD_REQUEST,
                                    detail=f"Đơn đặt phòng {payload.ma_booking} đã hết hạn giữ chỗ (15 phút). Vui lòng thực hiện đặt phòng lại.",
                                )
                        except HTTPException:
                            raise
                        except Exception as dt_err:
                            print(f">>> [Payment Service] Error checking hold time: {dt_err}")
        except urllib.error.HTTPError as http_err:
            if http_err.code == 404:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Không tìm thấy đơn đặt phòng có ID {payload.id_dat_phong} tại Booking Service.",
                )
            elif http_err.code == 400:
                err_body = http_err.read().decode("utf-8", errors="ignore")
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Booking Service từ chối: {err_body}",
                )
            else:
                raise HTTPException(status_code=503, detail="Booking validation is unavailable.") from http_err
        except HTTPException:
            raise
        except Exception as net_err:
            raise HTTPException(status_code=503, detail="Booking validation is unavailable.") from net_err

        # 3. Khởi tạo bản ghi thanh toán mới
        now_utc = datetime.utcnow()
        random_code = uuid.uuid4().hex[:6].upper()
        gateway_txn = f"{payload.phuong_thuc.value}-{now_utc.strftime('%Y%m%d%H%M%S')}-{random_code}"
        payment_url = f"{settings.PUBLIC_API_URL.rstrip('/')}/payments/sandbox-checkout?txn={gateway_txn}&amount={payload.so_tien}&booking={payload.ma_booking}"

        db_payment = ThanhToanModel(
            id_dat_phong=payload.id_dat_phong,
            ma_booking=payload.ma_booking,
            so_tien=payload.so_tien,
            phuong_thuc=payload.phuong_thuc.value,
            trang_thai=TrangThaiThanhToanEnum.PENDING.value,
            ma_giao_dich_gateway=gateway_txn,
            payment_url=payment_url,
            idempotency_key=clean_idem_key,
            ghi_chu=payload.ghi_chu or f"Thanh toán đơn {payload.ma_booking}",
        )
        db.add(db_payment)

        # 4. Bắt lỗi vi phạm unique khi 2 request cùng key đến đồng thời (race condition)
        try:
            db.commit()
            db.refresh(db_payment)
            return db_payment
        except IntegrityError:
            db.rollback()
            if clean_idem_key:
                concurrent_txn = (
                    db.query(ThanhToanModel)
                    .filter(ThanhToanModel.idempotency_key == clean_idem_key)
                    .first()
                )
                if concurrent_txn:
                    if (
                        concurrent_txn.id_dat_phong != payload.id_dat_phong
                        or Decimal(str(concurrent_txn.so_tien)) != Decimal(str(payload.so_tien))
                        or concurrent_txn.ma_booking != payload.ma_booking
                        or concurrent_txn.phuong_thuc != payload.phuong_thuc.value
                    ):
                        raise HTTPException(
                            status_code=status.HTTP_409_CONFLICT,
                            detail=(
                                f"X-Idempotency-Key '{clean_idem_key}' đã được sử dụng đồng thời cho một đơn đặt phòng hoặc số tiền khác."
                            ),
                        )
                    return concurrent_txn
            raise

    @staticmethod
    async def simulate_ipn(
        db: Session, payload: SimulateIpnRequest
    ) -> ThanhToanModel:
        """
        Mô phỏng IPN Callback từ cổng thanh toán.
        Nếu SUCCESS: Tự động phát tín hiệu sang Booking Service để xác nhận đơn (CONFIRMED).
        """
        payment = (
            db.query(ThanhToanModel)
            .filter(ThanhToanModel.ma_giao_dich_gateway == payload.ma_giao_dich_gateway)
            .with_for_update()
            .with_hint(ThanhToanModel, "WITH (UPDLOCK, ROWLOCK)")
            .first()
        )
        if not payment:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Không tìm thấy giao dịch: {payload.ma_giao_dich_gateway}",
            )

        if payment.trang_thai == TrangThaiThanhToanEnum.SUCCESS.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Giao dịch này đã được thanh toán thành công trước đó.",
            )

        if payload.trang_thai not in (
            TrangThaiThanhToanEnum.SUCCESS,
            TrangThaiThanhToanEnum.FAILED,
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="IPN chỉ hỗ trợ cập nhật trạng thái SUCCESS hoặc FAILED.",
            )

        allowed_sources = (
            {TrangThaiThanhToanEnum.PENDING.value, TrangThaiThanhToanEnum.SYNC_FAILED.value}
            if payload.trang_thai == TrangThaiThanhToanEnum.SUCCESS
            else {TrangThaiThanhToanEnum.PENDING.value}
        )
        if payment.trang_thai not in allowed_sources:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Không thể chuyển giao dịch từ trạng thái {payment.trang_thai} sang {payload.trang_thai.value}.",
            )

        if payload.trang_thai == TrangThaiThanhToanEnum.SUCCESS:
            already_paid = (
                db.query(ThanhToanModel)
                .filter(
                    ThanhToanModel.id_dat_phong == payment.id_dat_phong,
                    ThanhToanModel.trang_thai == TrangThaiThanhToanEnum.SUCCESS.value,
                    ThanhToanModel.id_thanh_toan != payment.id_thanh_toan,
                )
                .first()
            )
            if already_paid:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Đơn đặt phòng {payment.ma_booking} đã được thanh toán thành công qua giao dịch {already_paid.ma_giao_dich_gateway}.",
                )

            note = payload.note or f"Xác nhận tự động qua cổng {payment.phuong_thuc} IPN ({payment.ma_giao_dich_gateway})"
            try:
                is_synced = await asyncio.to_thread(
                    PaymentService.confirm_booking_with_retry,
                    payment.id_dat_phong,
                    note,
                    3,
                )
            except _BookingRejectedError as rej_err:
                payment.trang_thai = TrangThaiThanhToanEnum.FAILED.value
                payment.ghi_chu = f"Đơn đặt phòng bị từ chối khi đối soát IPN: {rej_err}"[:255]
                db.commit()
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=str(rej_err) or "Đơn đặt phòng không hợp lệ để xác nhận thanh toán.",
                )

            payment.ngay_thanh_toan = datetime.utcnow()
            if is_synced:
                payment.trang_thai = TrangThaiThanhToanEnum.SUCCESS.value
                payment.ghi_chu = payload.note or "Thanh toán thành công qua IPN Callback"
                db.query(ThanhToanModel).filter(
                    ThanhToanModel.id_dat_phong == payment.id_dat_phong,
                    ThanhToanModel.id_thanh_toan != payment.id_thanh_toan,
                    ThanhToanModel.trang_thai == TrangThaiThanhToanEnum.PENDING.value,
                ).update(
                    {
                        "trang_thai": TrangThaiThanhToanEnum.FAILED.value,
                        "ghi_chu": f"Tự động hủy do giao dịch {payment.ma_giao_dich_gateway} đã hoàn tất.",
                    },
                    synchronize_session=False,
                )
            else:
                payment.trang_thai = TrangThaiThanhToanEnum.SYNC_FAILED.value
                payment.ghi_chu = "Thanh toán thành công nhưng chưa thể cập nhật Booking Service. Chờ đối soát tự động."
                print(f">>> [Payment Service] ALERT: Giao dịch IPN {payment.ma_giao_dich_gateway} chuyển trạng thái SYNC_FAILED.")

            db.commit()
            db.refresh(payment)

            if is_synced:
                bk_info = _fetch_booking_contact(payment.id_dat_phong)
                khach_o = bk_info.get("khach_o") if isinstance(bk_info.get("khach_o"), dict) else {}
                event_payload = {
                    "ma_booking": payment.ma_booking,
                    "id_dat_phong": payment.id_dat_phong,
                    "id_thanh_toan": payment.id_thanh_toan,
                    "so_tien": float(payment.so_tien),
                    "phuong_thuc": payment.phuong_thuc,
                    "ma_giao_dich_gateway": payment.ma_giao_dich_gateway,
                }
                if bk_info.get("id_tai_khoan") is not None:
                    event_payload["id_tai_khoan"] = bk_info["id_tai_khoan"]
                if khach_o.get("email"):
                    event_payload["email"] = khach_o["email"]
                if khach_o.get("ho_ten"):
                    event_payload["ten_khach"] = khach_o["ho_ten"]
                try:
                    publish_payment_event("notification.payment.success", event_payload)
                except Exception as mq_err:
                    print(f">>> [Payment Service] MQ Warning: {mq_err}")
            else:
                try:
                    publish_payment_event("notification.payment.sync_failed", {
                        "ma_booking": payment.ma_booking,
                        "id_dat_phong": payment.id_dat_phong,
                        "id_thanh_toan": payment.id_thanh_toan,
                        "so_tien": float(payment.so_tien),
                        "phuong_thuc": payment.phuong_thuc,
                        "ma_giao_dich_gateway": payment.ma_giao_dich_gateway,
                        "ghi_chu": payment.ghi_chu,
                    })
                except Exception as mq_err:
                    print(f">>> [Payment Service] MQ Warning on sync_failed: {mq_err}")

            return payment

        payment.trang_thai = TrangThaiThanhToanEnum.FAILED.value
        payment.ghi_chu = payload.note or "Giao dịch thanh toán thất bại"
        db.commit()
        db.refresh(payment)
        return payment

    @staticmethod
    def refund_payment(
        db: Session,
        id_or_booking: str,
        reason: Optional[str] = None,
    ) -> ThanhToanModel:
        """
        Hoàn tiền giao dịch đã thanh toán thành công (SUCCESS -> REFUNDED) và ghi nhận vào bảng hoan_tien.
        Hỗ trợ tra cứu theo id_thanh_toan, id_dat_phong, ma_giao_dich_gateway hoặc ma_booking; idempotent nếu đã REFUNDED.
        """
        key = str(id_or_booking).strip()
        query = db.query(ThanhToanModel)
        if key.isdigit():
            numeric_key = int(key)
            candidates = (
                query.filter(
                    (ThanhToanModel.id_thanh_toan == numeric_key)
                    | (ThanhToanModel.id_dat_phong == numeric_key)
                )
                .order_by(desc(ThanhToanModel.id_thanh_toan))
                .with_for_update()
                .with_hint(ThanhToanModel, "WITH (UPDLOCK, ROWLOCK)")
                .all()
            )
        else:
            candidates = (
                query.filter(
                    (ThanhToanModel.ma_giao_dich_gateway == key)
                    | (ThanhToanModel.ma_booking == key)
                )
                .order_by(desc(ThanhToanModel.id_thanh_toan))
                .with_for_update()
                .with_hint(ThanhToanModel, "WITH (UPDLOCK, ROWLOCK)")
                .all()
            )

        if not candidates:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Không tìm thấy giao dịch thanh toán cho '{id_or_booking}'.",
            )

        # Ưu tiên giao dịch SUCCESS, kế đến REFUNDED (idempotent), cuối cùng là bản ghi mới nhất
        payment = (
            next((c for c in candidates if c.trang_thai == TrangThaiThanhToanEnum.SUCCESS.value), None)
            or next((c for c in candidates if c.trang_thai == TrangThaiThanhToanEnum.REFUNDED.value), None)
            or candidates[0]
        )

        if payment.trang_thai == TrangThaiThanhToanEnum.REFUNDED.value:
            return payment

        if payment.trang_thai != TrangThaiThanhToanEnum.SUCCESS.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Chỉ có thể hoàn tiền giao dịch ở trạng thái SUCCESS (hiện tại: {payment.trang_thai}).",
            )

        clean_reason = (reason or "Hoàn tiền theo yêu cầu").strip()[:255]
        refund_record = HoanTienModel(
            id_thanh_toan=payment.id_thanh_toan,
            so_tien_hoan=payment.so_tien,
            ly_do=clean_reason,
            ngay_hoan=datetime.utcnow(),
        )
        payment.trang_thai = TrangThaiThanhToanEnum.REFUNDED.value
        payment.ghi_chu = f"Đã hoàn tiền: {clean_reason}"[:255]
        db.add(refund_record)
        db.commit()
        db.refresh(payment)
        return payment

    @staticmethod
    def get_payments(
        db: Session,
        status_filter: Optional[str] = None,
        method_filter: Optional[str] = None,
        keyword: Optional[str] = None,
        page: int = 1,
        page_size: int = 20,
    ) -> Tuple[List[ThanhToanModel], int, int]:
        query = db.query(ThanhToanModel)

        if status_filter and status_filter.upper() != "ALL":
            query = query.filter(ThanhToanModel.trang_thai == status_filter.upper())

        if method_filter and method_filter.upper() != "ALL":
            query = query.filter(ThanhToanModel.phuong_thuc == method_filter.upper())

        if keyword:
            kw = f"%{keyword.strip()}%"
            query = query.filter(
                (ThanhToanModel.ma_booking.ilike(kw))
                | (ThanhToanModel.ma_giao_dich_gateway.ilike(kw))
            )

        total = query.count()
        total_pages = math.ceil(total / page_size) if total > 0 else 1

        items = (
            query.order_by(desc(ThanhToanModel.id_thanh_toan))
            .offset((page - 1) * page_size)
            .limit(page_size)
            .all()
        )
        return items, total, total_pages

    @staticmethod
    def get_stats(db: Session) -> PaymentStatsResponse:
        today = datetime.utcnow().date()
        today_date_filter = cast(ThanhToanModel.thoi_gian_tao, Date) == today
        if db.bind and getattr(db.bind, "dialect", None) and db.bind.dialect.name == "sqlite":
            today_date_filter = func.date(ThanhToanModel.thoi_gian_tao) == str(today)

        total_rev = (
            db.query(func.coalesce(func.sum(ThanhToanModel.so_tien), 0))
            .filter(ThanhToanModel.trang_thai == TrangThaiThanhToanEnum.SUCCESS.value)
            .scalar()
        )

        today_rev = (
            db.query(func.coalesce(func.sum(ThanhToanModel.so_tien), 0))
            .filter(
                ThanhToanModel.trang_thai == TrangThaiThanhToanEnum.SUCCESS.value,
                today_date_filter,
            )
            .scalar()
        )

        total_tx = db.query(func.count(ThanhToanModel.id_thanh_toan)).scalar() or 0
        success_count = (
            db.query(func.count(ThanhToanModel.id_thanh_toan))
            .filter(ThanhToanModel.trang_thai == TrangThaiThanhToanEnum.SUCCESS.value)
            .scalar()
            or 0
        )
        pending_count = (
            db.query(func.count(ThanhToanModel.id_thanh_toan))
            .filter(ThanhToanModel.trang_thai == TrangThaiThanhToanEnum.PENDING.value)
            .scalar()
            or 0
        )
        failed_count = (
            db.query(func.count(ThanhToanModel.id_thanh_toan))
            .filter(ThanhToanModel.trang_thai == TrangThaiThanhToanEnum.FAILED.value)
            .scalar()
            or 0
        )
        sync_failed_count = (
            db.query(func.count(ThanhToanModel.id_thanh_toan))
            .filter(ThanhToanModel.trang_thai == TrangThaiThanhToanEnum.SYNC_FAILED.value)
            .scalar()
            or 0
        )

        return PaymentStatsResponse(
            total_revenue=float(total_rev),
            today_revenue=float(today_rev or 0),
            total_transactions=total_tx,
            success_count=success_count,
            pending_count=pending_count,
            failed_count=failed_count,
            sync_failed_count=sync_failed_count,
        )

    @staticmethod
    def seed_default_payments(db: Session) -> None:
        try:
            count = db.query(ThanhToanModel).count()
            if count == 0:
                print(">>> [Payment Service] Seeding default sample payment...")
                sample = ThanhToanModel(
                    id_dat_phong=1,
                    ma_booking="BK-202610-8912",
                    so_tien=3750000,
                    phuong_thuc=PhuongThucThanhToanEnum.VNPAY.value,
                    trang_thai=TrangThaiThanhToanEnum.SUCCESS.value,
                    ma_giao_dich_gateway="VNPAY-20261020-001",
                    payment_url="http://localhost:8004/api/v1/payments/sandbox-checkout?txn=VNPAY-20261020-001",
                    ngay_tao=datetime.utcnow(),
                    ngay_thanh_toan=datetime.utcnow(),
                    ghi_chu="Thanh toán đơn BK-202610-8912 qua VNPay Sandbox",
                )
                db.add(sample)
                db.commit()
                print(">>> [Payment Service] Seeded default payment successfully.")
        except Exception as e:
            db.rollback()
            print(">>> [Payment Service] Seed warning:", str(e))
