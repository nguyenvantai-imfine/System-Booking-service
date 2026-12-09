"""Idempotent demo data seeder for all 6 LuxeStay SQL Server databases."""
import os
from datetime import date, datetime, timedelta
import pyodbc


def connect() -> pyodbc.Connection:
    pwd = os.environ["DB_PASSWORD"]
    conn_str = (
        "DRIVER={ODBC Driver 18 for SQL Server};"
        "SERVER=sqlserver;"
        "UID=sa;"
        f"PWD={pwd};"
        "TrustServerCertificate=yes;"
    )
    return pyodbc.connect(conn_str, autocommit=False)


def seed() -> None:
    conn = connect()
    cur = conn.cursor()
    try:
        # 1. Verify demo accounts exist
        users = {
            row[1]: row[0]
            for row in cur.execute(
                "SELECT id_tai_khoan, ten_dang_nhap FROM user_service.dbo.tai_khoan"
            ).fetchall()
        }
        admin_id = users.get("admin", 1)
        partner_id = users.get("partner1", 2)
        customer_id = users.get("customer1", 3)

        # 2. Seed hotels (skip if already seeded)
        existing = cur.execute(
            "SELECT COUNT(*) FROM hotel_service.dbo.khach_san WHERE ten_khach_san = N'LuxeStay Grand Ocean Đà Nẵng'"
        ).fetchone()[0]
        if existing > 0:
            print("Demo data already exists in hotel_service. Skipping.")
            return

        hotels_spec = [
            {
                "ten": "LuxeStay Grand Ocean Đà Nẵng",
                "email": "grandocean@luxestay.vn",
                "sdt": "02363888999",
                "trang_thai": "HOAT_DONG",
                "dia_chi": "288 Võ Nguyên Giáp, Mỹ An",
                "phuong_xa": "Mỹ An",
                "quan_huyen": "Ngũ Hành Sơn",
                "thanh_pho": "Đà Nẵng",
                "tinh": "Đà Nẵng",
                "kinh_do": 108.2469,
                "vi_do": 16.0471,
                "img": "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1200",
                "mota": "Khu nghỉ dưỡng 5 sao hướng biển Mỹ Khê với hồ bơi vô cực và spa cao cấp.",
                "rooms": [
                    {
                        "ten": "Deluxe Hướng Biển",
                        "mo_ta": "Phòng 42m2 ban công hướng thẳng biển Mỹ Khê, giường King.",
                        "nl": 2,
                        "te": 1,
                        "gia": 1800000,
                        "dt": 42.0,
                        "so_phongs": ["101", "102", "103"],
                        "promo": ("OCEAN20", 20.0, "Ưu đãi mùa biển giảm 20%"),
                    },
                    {
                        "ten": "Suite Tổng Thống",
                        "mo_ta": "Căn hộ hạng sang 85m2 phòng khách riêng, bồn tắm view toàn cảnh.",
                        "nl": 4,
                        "te": 2,
                        "gia": 3500000,
                        "dt": 85.0,
                        "so_phongs": ["201", "202"],
                        "promo": None,
                    },
                ],
            },
            {
                "ten": "LuxeStay Pine Valley Đà Lạt",
                "email": "pinevalley@luxestay.vn",
                "sdt": "02633777888",
                "trang_thai": "HOAT_DONG",
                "dia_chi": "18 Hồ Tuyền Lâm, Phường 3",
                "phuong_xa": "Phường 3",
                "quan_huyen": "Thành phố Đà Lạt",
                "thanh_pho": "Đà Lạt",
                "tinh": "Lâm Đồng",
                "kinh_do": 108.4265,
                "vi_do": 11.9036,
                "img": "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=1200",
                "mota": "Biệt thự nghỉ dưỡng giữa rừng thông yên tĩnh bên hồ Tuyền Lâm.",
                "rooms": [
                    {
                        "ten": "Bungalow Rừng Thông",
                        "mo_ta": "Nhà gỗ riêng tư 48m2 có lò sưởi và sân hiên ngắm sương sớm.",
                        "nl": 2,
                        "te": 1,
                        "gia": 1500000,
                        "dt": 48.0,
                        "so_phongs": ["DL01", "DL02"],
                        "promo": None,
                    },
                    {
                        "ten": "Superior Vườn Hoa",
                        "mo_ta": "Phòng ấm cúng 32m2 nhìn ra thung lũng hoa.",
                        "nl": 2,
                        "te": 0,
                        "gia": 950000,
                        "dt": 32.0,
                        "so_phongs": ["DL03", "DL04"],
                        "promo": None,
                    },
                ],
            },
            {
                "ten": "LuxeStay Heritage Hà Nội",
                "email": "heritage@luxestay.vn",
                "sdt": "02439996666",
                "trang_thai": "HOAT_DONG",
                "dia_chi": "45 Hàng Trống, Hoàn Kiếm",
                "phuong_xa": "Hàng Trống",
                "quan_huyen": "Hoàn Kiếm",
                "thanh_pho": "Hà Nội",
                "tinh": "Hà Nội",
                "kinh_do": 105.8501,
                "vi_do": 21.0285,
                "img": "https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?w=1200",
                "mota": "Khách sạn boutique phong cách Đông Dương ngay trung tâm phố cổ.",
                "rooms": [
                    {
                        "ten": "Executive Phố Cổ",
                        "mo_ta": "Phòng 38m2 thiết kế Indochine cổ điển, cách Hồ Gươm 2 phút đi bộ.",
                        "nl": 2,
                        "te": 1,
                        "gia": 1600000,
                        "dt": 38.0,
                        "so_phongs": ["HN01", "HN02"],
                        "promo": None,
                    }
                ],
            },
            {
                "ten": "LuxeStay Saigon Riverside",
                "email": "riverside@luxestay.vn",
                "sdt": "02838223344",
                "trang_thai": "CHO_DUYET",
                "dia_chi": "12 Tôn Đức Thắng, Bến Nghé",
                "phuong_xa": "Bến Nghé",
                "quan_huyen": "Quận 1",
                "thanh_pho": "Hồ Chí Minh",
                "tinh": "Hồ Chí Minh",
                "kinh_do": 106.7061,
                "vi_do": 10.7769,
                "img": "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=1200",
                "mota": "Khách sạn hiện đại ven sông Sài Gòn đang chờ Admin phê duyệt.",
                "rooms": [
                    {
                        "ten": "River View Deluxe",
                        "mo_ta": "Phòng 40m2 tầng cao ngắm sông Sài Gòn và cầu Ba Son.",
                        "nl": 2,
                        "te": 1,
                        "gia": 2100000,
                        "dt": 40.0,
                        "so_phongs": ["SG01", "SG02"],
                        "promo": None,
                    }
                ],
            },
        ]

        created_rooms = {}  # (hotel_name, room_type_name) -> (hotel_id, rt_id, gia, first_room_id, first_so_phong)

        for h in hotels_spec:
            cur.execute(
                """
                INSERT INTO hotel_service.dbo.khach_san
                (id_tai_khoan, ten_khach_san, email_khach_san, sdt_khach_san, trang_thai,
                 dia_chi, phuong_xa, quan_huyen, thanh_pho, tinh, quoc_gia,
                 kinh_do, vi_do, ten_nguoi_lien_he, sdt_nguoi_lien_he)
                OUTPUT INSERTED.id_khach_san
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, N'Việt Nam', ?, ?, N'Chủ Khách Sạn Đại Dương', '0900000002')
                """,
                partner_id,
                h["ten"],
                h["email"],
                h["sdt"],
                h["trang_thai"],
                h["dia_chi"],
                h["phuong_xa"],
                h["quan_huyen"],
                h["thanh_pho"],
                h["tinh"],
                h["kinh_do"],
                h["vi_do"],
            )
            hotel_id = cur.fetchone()[0]

            cur.execute(
                """
                INSERT INTO hotel_service.dbo.hinh_anh_khach_san (id_khach_san, duong_dan_anh, loai_anh, la_anh_chinh, thu_tu)
                VALUES (?, ?, N'chung', 1, 1)
                """,
                hotel_id,
                h["img"],
            )
            cur.execute(
                """
                INSERT INTO hotel_service.dbo.thong_tin_khach_san (id_khach_san, loai_thong_tin, noi_dung)
                VALUES (?, N'MO_TA', ?)
                """,
                hotel_id,
                h["mota"],
            )
            cur.execute(
                """
                INSERT INTO hotel_service.dbo.quy_tac_khach_san (id_khach_san, loai_chinh_sach, ten, gia_tri_chon, mo_ta)
                VALUES (?, N'CHECK_IN_OUT', N'Giờ nhận / trả phòng', N'14:00 - 12:00', N'Nhận phòng từ 14:00, trả phòng trước 12:00.')
                """,
                hotel_id,
            )
            cur.execute(
                """
                INSERT INTO hotel_service.dbo.danh_muc_tien_ich (id_khach_san, ten_danh_muc, icon_danh_muc)
                OUTPUT INSERTED.id_danh_muc
                VALUES (?, N'Tiện ích nổi bật', N'sparkles')
                """,
                hotel_id,
            )
            dm_id = cur.fetchone()[0]
            for tn in ["Wi-Fi tốc độ cao", "Hồ bơi", "Bữa sáng miễn phí", "Lễ tân 24/7"]:
                cur.execute(
                    "INSERT INTO hotel_service.dbo.chi_tiet_tien_nghi (id_danh_muc, ten_tien_ich) VALUES (?, ?)",
                    dm_id,
                    tn,
                )

            # Room types & rooms
            for rt in h["rooms"]:
                cur.execute(
                    """
                    INSERT INTO room_service.dbo.loai_phong
                    (id_khach_san, ten_loai_phong, mo_ta, suc_chua_nguoi_lon, suc_chua_tre_em, gia_co_ban_mot_dem, dien_tich_m2, so_luong_phong)
                    OUTPUT INSERTED.id_loai_phong
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    hotel_id,
                    rt["ten"],
                    rt["mo_ta"],
                    rt["nl"],
                    rt["te"],
                    rt["gia"],
                    rt["dt"],
                    len(rt["so_phongs"]),
                )
                rt_id = cur.fetchone()[0]

                for ti in ["Điều hòa", "Smart TV", "Minibar", "Bồn tắm"]:
                    cur.execute(
                        "INSERT INTO room_service.dbo.tien_ich_phong (id_loai_phong, ten_tien_ich) VALUES (?, ?)",
                        rt_id,
                        ti,
                    )

                first_room_id = None
                for sp in rt["so_phongs"]:
                    cur.execute(
                        """
                        INSERT INTO room_service.dbo.phong (id_loai_phong, id_khach_san, so_phong, tang, trang_thai)
                        OUTPUT INSERTED.id_phong
                        VALUES (?, ?, ?, 1, 'AVAILABLE')
                        """,
                        rt_id,
                        hotel_id,
                        sp,
                    )
                    rid = cur.fetchone()[0]
                    if first_room_id is None:
                        first_room_id = rid

                if rt["promo"]:
                    code, pct, desc = rt["promo"]
                    cur.execute(
                        """
                        INSERT INTO room_service.dbo.khuyen_mai_phong (id_loai_phong, ma_khuyen_mai, ngay_bat_dau, ngay_ket_thuc, phan_tram_giam, mo_ta)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        rt_id,
                        code,
                        date.today() - timedelta(days=7),
                        date.today() + timedelta(days=90),
                        pct,
                        desc,
                    )

                created_rooms[(h["ten"], rt["ten"])] = (hotel_id, rt_id, rt["gia"], first_room_id, rt["so_phongs"][0])

        # 3. Seed 2 demo bookings + payments (leave room 101 & 102 free in Grand Ocean by picking room 103)
        h_ocean, rt_ocean, gia_ocean, _, _ = created_rooms[("LuxeStay Grand Ocean Đà Nẵng", "Deluxe Hướng Biển")]
        room_103_id = cur.execute(
            "SELECT id_phong FROM room_service.dbo.phong WHERE id_khach_san = ? AND so_phong = '103'",
            h_ocean,
        ).fetchone()[0]

        h_pine, rt_pine, gia_pine, room_dl01_id, _ = created_rooms[("LuxeStay Pine Valley Đà Lạt", "Bungalow Rừng Thông")]

        now = datetime.now()
        # Booking 1: CONFIRMED (future, 2 nights -> 3,600,000 + 360,000 VAT = 3,960,000)
        ci1 = date.today() + timedelta(days=10)
        co1 = date.today() + timedelta(days=12)
        cur.execute(
            """
            INSERT INTO booking_service.dbo.dat_phong
            (ma_booking, id_tai_khoan, id_khach_san, ngay_nhan_phong, ngay_tra_phong, tien_phong, thue_phi, tong_tien, trang_thai, han_giu_cho)
            OUTPUT INSERTED.id_dat_phong
            VALUES ('BK-DEMO-001', ?, ?, ?, ?, 3600000, 360000, 3960000, 'CONFIRMED', ?)
            """,
            customer_id,
            h_ocean,
            ci1,
            co1,
            now + timedelta(minutes=15),
        )
        bk1_id = cur.fetchone()[0]
        cur.execute(
            """
            INSERT INTO booking_service.dbo.chi_tiet_dat_phong (id_dat_phong, id_phong, id_loai_phong, so_phong, ten_loai_phong, gia_tai_thoi_diem_dat)
            VALUES (?, ?, ?, '103', N'Deluxe Hướng Biển', ?)
            """,
            bk1_id,
            room_103_id,
            rt_ocean,
            gia_ocean,
        )
        cur.execute(
            """
            INSERT INTO booking_service.dbo.thong_tin_khach_o (id_dat_phong, ho_ten, email, sdt, ghi_chu_dac_biet)
            VALUES (?, N'Nguyễn Văn An', 'customer@gmail.com', '0900000003', N'Phòng tầng cao, yên tĩnh')
            """,
            bk1_id,
        )
        cur.execute(
            """
            INSERT INTO booking_service.dbo.nhat_ky_trang_thai_booking (id_dat_phong, trang_thai_cu, trang_thai_moi, ly_do)
            VALUES (?, 'PENDING_PAYMENT', 'CONFIRMED', N'Thanh toán VNPAY thành công')
            """,
            bk1_id,
        )
        cur.execute(
            """
            INSERT INTO payment_service.dbo.thanh_toan
            (id_dat_phong, ma_booking, so_tien, phuong_thuc, trang_thai, ma_giao_dich_gateway, ngay_thanh_toan, ghi_chu)
            VALUES (?, 'BK-DEMO-001', 3960000, 'VNPAY', 'SUCCESS', 'GW-DEMO-VNPAY-001', ?, N'Thanh toán đặt phòng LuxeStay Grand Ocean')
            """,
            bk1_id,
            now - timedelta(hours=2),
        )

        # Booking 2: COMPLETED (past, 2 nights -> 3,000,000 + 300,000 VAT = 3,300,000)
        ci2 = date.today() - timedelta(days=5)
        co2 = date.today() - timedelta(days=3)
        cur.execute(
            """
            INSERT INTO booking_service.dbo.dat_phong
            (ma_booking, id_tai_khoan, id_khach_san, ngay_nhan_phong, ngay_tra_phong, tien_phong, thue_phi, tong_tien, trang_thai, han_giu_cho)
            OUTPUT INSERTED.id_dat_phong
            VALUES ('BK-DEMO-002', ?, ?, ?, ?, 3000000, 300000, 3300000, 'COMPLETED', ?)
            """,
            customer_id,
            h_pine,
            ci2,
            co2,
            now - timedelta(days=6),
        )
        bk2_id = cur.fetchone()[0]
        cur.execute(
            """
            INSERT INTO booking_service.dbo.chi_tiet_dat_phong (id_dat_phong, id_phong, id_loai_phong, so_phong, ten_loai_phong, gia_tai_thoi_diem_dat)
            VALUES (?, ?, ?, 'DL01', N'Bungalow Rừng Thông', ?)
            """,
            bk2_id,
            room_dl01_id,
            rt_pine,
            gia_pine,
        )
        cur.execute(
            """
            INSERT INTO booking_service.dbo.thong_tin_khach_o (id_dat_phong, ho_ten, email, sdt)
            VALUES (?, N'Nguyễn Văn An', 'customer@gmail.com', '0900000003')
            """,
            bk2_id,
        )
        cur.execute(
            """
            INSERT INTO booking_service.dbo.nhat_ky_trang_thai_booking (id_dat_phong, trang_thai_cu, trang_thai_moi, ly_do)
            VALUES (?, 'CONFIRMED', 'COMPLETED', N'Khách đã check-out')
            """,
            bk2_id,
        )
        cur.execute(
            """
            INSERT INTO payment_service.dbo.thanh_toan
            (id_dat_phong, ma_booking, so_tien, phuong_thuc, trang_thai, ma_giao_dich_gateway, ngay_thanh_toan, ghi_chu)
            VALUES (?, 'BK-DEMO-002', 3300000, 'MOMO', 'SUCCESS', 'GW-DEMO-MOMO-002', ?, N'Thanh toán đặt phòng LuxeStay Pine Valley')
            """,
            bk2_id,
            now - timedelta(days=5),
        )

        # 4. Seed notifications
        notifs = [
            (
                customer_id,
                "PAYMENT_SUCCESS",
                "customer@gmail.com",
                "BK-DEMO-001",
                "Thanh toán thành công đơn BK-DEMO-001",
                "<p>Đơn đặt phòng tại <b>LuxeStay Grand Ocean Đà Nẵng</b> (3.960.000 VNĐ) đã được xác nhận.</p>",
            ),
            (
                admin_id,
                "SYSTEM",
                "admin@hotel.com",
                None,
                "Khách sạn mới chờ duyệt: LuxeStay Saigon Riverside",
                "<p>Đối tác <b>partner1</b> vừa đăng ký khách sạn <b>LuxeStay Saigon Riverside</b>, vui lòng kiểm tra và phê duyệt.</p>",
            ),
            (
                partner_id,
                "BOOKING_CONFIRMED",
                "partner@hotel.com",
                "BK-DEMO-001",
                "Đơn đặt phòng mới BK-DEMO-001",
                "<p>Khách hàng <b>Nguyễn Văn An</b> đã đặt phòng 103 tại LuxeStay Grand Ocean Đà Nẵng.</p>",
            ),
        ]
        for uid, ltb, email, ma_bk, title, html in notifs:
            cur.execute(
                """
                INSERT INTO notification_service.dbo.thong_bao
                (id_tai_khoan, loai_thong_bao, kenh_gui, nguoi_nhan, trang_thai, ma_booking, ngay_gui, is_read)
                OUTPUT INSERTED.id_thong_bao
                VALUES (?, ?, 'IN_APP', ?, 'SENT', ?, ?, 0)
                """,
                uid,
                ltb,
                email,
                ma_bk,
                now,
            )
            tb_id = cur.fetchone()[0]
            cur.execute(
                """
                INSERT INTO notification_service.dbo.noi_dung_thong_bao (id_thong_bao, tieu_de, noi_dung_html, noi_dung_text)
                VALUES (?, ?, ?, ?)
                """,
                tb_id,
                title,
                html,
                title,
            )

        conn.commit()
        print("Seeded demo data successfully: 4 hotels, 6 room types, 13 rooms, 2 bookings, 2 payments, 3 notifications.")
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


if __name__ == "__main__":
    seed()
