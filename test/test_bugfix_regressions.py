import asyncio
import importlib
import os
import sys
import unittest
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from unittest.mock import MagicMock, patch

ROOT = Path(__file__).resolve().parents[1]


def _load_module(rel_dir: str, module_name: str):
    service_path = str(ROOT / rel_dir)
    for mod in list(sys.modules):
        if mod == "src" or mod.startswith("src."):
            del sys.modules[mod]
    for p in list(sys.path):
        norm = os.path.normcase(os.path.abspath(p or os.getcwd()))
        if norm.startswith(os.path.normcase(str(ROOT / "services"))) or norm == os.path.normcase(
            str(ROOT / "gateway")
        ):
            sys.path.remove(p)
    sys.path.insert(0, service_path)
    os.chdir(service_path)
    return importlib.import_module(module_name)


class BugfixRegressionTests(unittest.TestCase):
    def test_gateway_blocks_internal_paths_and_parses_csv_cors(self):
        with patch.dict(
            os.environ,
            {"CORS_ORIGINS": "http://localhost:3000,http://localhost:3001"},
            clear=False,
        ):
            cfg = _load_module("gateway", "src.core.config")
            self.assertEqual(
                cfg.GatewaySettings().CORS_ORIGINS,
                ["http://localhost:3000", "http://localhost:3001"],
            )
            gw = importlib.import_module("src.main")
            self.assertIsNone(gw.resolve_target_url("/api/v1/notifications/internal-send"))
            self.assertIsNone(gw.resolve_target_url("/api/v1/bookings/booked-room-ids"))
            self.assertIsNone(gw.resolve_target_url("/api/v1/bookings/release-expired"))
            self.assertIn("x-internal-secret", gw.STRIPPED_REQUEST_HEADERS)
            self.assertIn("x-internal-service-secret", gw.STRIPPED_REQUEST_HEADERS)

    def test_user_service_protects_admin_lock_and_blank_username(self):
        from fastapi import HTTPException
        from pydantic import ValidationError

        auth_schema = _load_module("services/user-service", "src.schemas.auth_schema")
        user_service_mod = importlib.import_module("src.services.user_service")
        models = importlib.import_module("src.models")

        with self.assertRaises(ValidationError):
            auth_schema.RegisterRequest(
                ten_dang_nhap="   ",
                email="blank@example.com",
                mat_khau="123456",
            )

        admin_user = MagicMock()
        admin_user.id_tai_khoan = 1
        admin_user.ten_dang_nhap = "admin"
        admin_user.vai_tro = models.VaiTroEnum.ADMIN
        db = MagicMock()
        db.query.return_value.options.return_value.filter.return_value.first.return_value = admin_user

        with self.assertRaises(HTTPException) as ctx:
            user_service_mod.UserService.change_user_status(
                db, 1, models.TrangThaiTaiKhoanEnum.LOCKED, current_admin_id=1
            )
        self.assertEqual(ctx.exception.status_code, 400)

    def test_hotel_service_anh_dai_dien_and_null_guard(self):
        from pydantic import ValidationError

        hotel_model = _load_module("services/hotel-service", "src.models.khach_san")
        hotel_schema = importlib.import_module("src.schemas.hotel_schema")

        h = hotel_model.KhachSanModel(id_tai_khoan=2, ten_khach_san="Test Hotel")
        img1 = MagicMock(la_anh_chinh=False, duong_dan_anh="https://example.com/1.jpg")
        img2 = MagicMock(la_anh_chinh=True, duong_dan_anh="https://example.com/main.jpg")
        h.hinh_anh = [img1, img2]
        self.assertEqual(h.anh_dai_dien, "https://example.com/main.jpg")

        with self.assertRaises(ValidationError):
            hotel_schema.KhachSanUpdate(ten_khach_san=None)

    def test_room_service_null_and_promo_date_validation(self):
        from pydantic import ValidationError

        room_schema = _load_module("services/room-service", "src.schemas.room_type_schema")
        with self.assertRaises(ValidationError):
            room_schema.LoaiPhongUpdate(suc_chua_tre_em=None)
        with self.assertRaises(ValidationError):
            room_schema.KhuyenMaiCreate(
                ma_khuyen_mai="SUMMER",
                ngay_bat_dau=date(2026, 6, 10),
                ngay_ket_thuc=date(2026, 6, 5),
                phan_tram_giam=10,
            )

    def test_booking_note_forward_hold_alias_and_utc_serialization(self):
        with patch.dict(os.environ, {"HOLD_EXPIRE_MINUTES": "25"}, clear=False):
            cfg = _load_module("services/booking-service", "src.core.config")
            self.assertEqual(cfg.Settings().HOLD_MINUTES, 25)

        endpoints = importlib.import_module("src.api.v1.endpoints.bookings")
        schema = importlib.import_module("src.schemas.booking_schema")

        db = MagicMock()
        with patch.object(endpoints.BookingService, "confirm_booking", return_value=None) as confirm:
            endpoints.confirm_booking("BK-1", db, {"sub": "1", "role": "ADMIN"}, note="Manual note")
            confirm.assert_called_once_with(db=db, id_or_code="BK-1", note="Manual note")

        resp = schema.BookingResponse(
            id_dat_phong=1,
            ma_booking="BK-1",
            id_tai_khoan=2,
            id_khach_san=1,
            ngay_nhan_phong=date(2026, 12, 10),
            ngay_tra_phong=date(2026, 12, 12),
            tien_phong=Decimal("1000000"),
            thue_phi=Decimal("100000"),
            tong_tien=Decimal("1100000"),
            trang_thai="PENDING_PAYMENT",
            han_giu_cho=datetime(2026, 12, 8, 8, 15, 0),
            ngay_tao=datetime(2026, 12, 8, 8, 0, 0),
            ngay_cap_nhat=datetime(2026, 12, 8, 8, 0, 0),
        )
        dumped = resp.model_dump(mode="json")
        self.assertTrue(dumped["han_giu_cho"].endswith("Z"))
        self.assertTrue(dumped["ngay_tao"].endswith("Z"))

    def test_payment_state_machine_and_utc_serialization(self):
        from fastapi import HTTPException

        ps_mod = _load_module("services/payment-service", "src.services.payment_service")
        schema = importlib.import_module("src.schemas.payment_schema")

        failed_payment = MagicMock(trang_thai="FAILED", id_dat_phong=10, id_thanh_toan=1, ma_booking="BK-10")
        db = MagicMock()
        db.query.return_value.filter.return_value.with_for_update.return_value.with_hint.return_value.first.return_value = failed_payment

        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(
                ps_mod.PaymentService.verify_otp(
                    db,
                    schema.VerifyOtpRequest(ma_giao_dich_gateway="VNPAY-12345", otp_code="123456"),
                )
            )
        self.assertEqual(ctx.exception.status_code, 400)

        p_resp = schema.PaymentResponse(
            id_thanh_toan=1,
            id_dat_phong=10,
            ma_booking="BK-10",
            so_tien=500000,
            phuong_thuc="VNPAY",
            trang_thai="SUCCESS",
            ma_giao_dich_gateway="VNPAY-12345",
            ngay_tao=datetime(2026, 12, 8, 8, 0, 0),
            ngay_thanh_toan=datetime(2026, 12, 8, 8, 1, 0),
        )
        self.assertTrue(p_resp.model_dump(mode="json")["ngay_tao"].endswith("Z"))

    def test_notification_payment_template_health_and_csv_cors(self):
        with patch.dict(
            os.environ,
            {"CORS_ORIGINS": "http://localhost:3000,http://localhost:3001"},
            clear=False,
        ):
            cfg = _load_module("services/notification-service", "src.core.config")
            self.assertEqual(
                cfg.Settings().CORS_ORIGINS,
                ["http://localhost:3000", "http://localhost:3001"],
            )

        templates = importlib.import_module("src.core.templates")
        subject, html, text_body = templates.render_payment_success_email(
            {
                "ma_booking": "BK-999",
                "so_tien": 2750000,
                "phuong_thuc": "VNPAY",
                "ma_giao_dich_gateway": "VNPAY-TEST-1",
            }
        )
        self.assertIn("2.750.000 đ", subject)
        self.assertIn("2.750.000 đ", html)
        self.assertIn("2.750.000 đ", text_body)
        self.assertNotIn(": 0 đ", text_body)

        security = importlib.import_module("src.core.security")
        self.assertTrue(security._is_trusted_internal_host("127.0.0.1"))
        self.assertTrue(security._is_trusted_internal_host("172.18.0.5"))
        self.assertFalse(security._is_trusted_internal_host("203.0.113.99"))

    def test_payment_refund_idempotency_and_booking_inactive_hotel_check(self):
        from fastapi import HTTPException
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker
        from sqlalchemy.pool import StaticPool

        ps_mod = _load_module("services/payment-service", "src.services.payment_service")
        db_mod = importlib.import_module("src.core.database")
        models = importlib.import_module("src.models")
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        db_mod.Base.metadata.create_all(engine)
        Session = sessionmaker(bind=engine)
        with Session() as db:
            txn = models.ThanhToanModel(
                id_dat_phong=77,
                ma_booking="BK-REFUND-77",
                so_tien=2200000,
                phuong_thuc="VNPAY",
                trang_thai="SUCCESS",
                ma_giao_dich_gateway="VNPAY-REFUND-77",
            )
            db.add(txn)
            db.commit()
            db.refresh(txn)

            refunded = ps_mod.PaymentService.refund_payment(db, "77", "Khach huy don")
            self.assertEqual(refunded.trang_thai, "REFUNDED")
            self.assertEqual(db.query(models.HoanTienModel).count(), 1)

            # Gọi lại lần 2 phải idempotent, không tạo thêm bản ghi hoàn tiền
            refunded_again = ps_mod.PaymentService.refund_payment(db, "77", "Khach huy don")
            self.assertEqual(refunded_again.trang_thai, "REFUNDED")
            self.assertEqual(db.query(models.HoanTienModel).count(), 1)
        engine.dispose()

        bs_mod = _load_module("services/booking-service", "src.services.booking_service")
        mock_inactive = MagicMock(status_code=200)
        mock_inactive.json.return_value = {"id_khach_san": 5, "trang_thai": "TAM_DUNG"}
        with patch("httpx.Client.get", return_value=mock_inactive):
            with self.assertRaises(HTTPException) as ctx:
                bs_mod.BookingService._verify_hotel_is_active(5)
        self.assertEqual(ctx.exception.status_code, 400)


if __name__ == "__main__":
    unittest.main()
