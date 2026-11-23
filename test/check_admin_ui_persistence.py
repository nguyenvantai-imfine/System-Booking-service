"""Verify only the freshly created Admin UI fixture IDs in acceptance SQL."""
import json
import sys

from check_freeze_evidence import guard
from run_isolated_acceptance import connect


if __name__ == "__main__":
    guard()
    fixture = json.load(sys.stdin)
    with connect("user_service") as db:
        row = db.execute("SELECT ten_dang_nhap,trang_thai FROM tai_khoan WHERE id_tai_khoan=?", fixture["user"]).fetchone()
        assert row and row[0].startswith("ui_") and row[1] == "ACTIVE"
    with connect("hotel_service") as db:
        row = db.execute("SELECT ten_khach_san,trang_thai FROM khach_san WHERE id_khach_san=?", fixture["hotel"]).fetchone()
        assert row and row[0].startswith("Admin UI ") and row[1] == "HOAT_DONG"
    with connect("room_service") as db:
        row = db.execute("SELECT so_phong,trang_thai FROM phong WHERE id_phong=?", fixture["room"]).fetchone()
        assert row and row[0].startswith("U3-") and row[1] == "MAINTENANCE"
    with connect("booking_service") as db:
        assert db.execute("SELECT trang_thai FROM dat_phong WHERE id_dat_phong=?", fixture["booking"]).fetchone()[0] == "CANCELLED"
        assert db.execute("SELECT COUNT(*) FROM nhat_ky_trang_thai_booking WHERE id_dat_phong=? AND trang_thai_moi='CONFIRMED'", fixture["booking"]).fetchone()[0] == 1
        assert db.execute("SELECT trang_thai FROM dat_phong WHERE id_dat_phong=?", fixture["paid_booking"]).fetchone()[0] == "CONFIRMED"
    with connect("payment_service") as db:
        assert db.execute("SELECT trang_thai FROM thanh_toan WHERE ma_giao_dich_gateway=?", fixture["payment"]).fetchone()[0] == "SUCCESS"
    with connect("notification_service") as db:
        assert db.execute("SELECT COUNT(*) FROM thong_bao WHERE id_thong_bao=?", fixture["notification"]).fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM noi_dung_thong_bao WHERE id_thong_bao=?", fixture["notification"]).fetchone()[0] == 0
    print("PASS: Admin UI mutations persisted across all six isolated SQL databases")
