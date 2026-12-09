# System-Booking-service / LuxeStay

Hệ thống đặt phòng khách sạn theo kiến trúc **SOA / Microservices** gồm 6 microservice FastAPI, API Gateway (`FastAPI` + `httpx`), 2 frontend Next.js (`customer-web` và `admin-dashboard`), 6 database SQL Server 2022 và RabbitMQ.

**Cập nhật 09/12/2026:** mở rộng phân quyền **Partner Portal** (duyệt khách sạn `CHO_DUYET` → `HOAT_DONG`), hoàn thiện quy trình hủy/hoàn tiền (`REFUNDED`), đối soát IPN `SYNC_FAILED`, đánh dấu đã đọc tất cả thông báo, cập nhật hồ sơ & đổi mật khẩu (`PUT /api/v1/users/me/password`), bộ test `test_bugfix_regressions.py` và seeder dữ liệu demo. Kiểm thử offline hiện tại đạt **16/16 suite backend** (89 unittest + 1 script hợp đồng Gateway), **5/5 package TypeScript check-types** và **13/13 unit test frontend**. *(Lưu ý: các tài liệu trong `docs/` giữ mốc nghiệm thu lịch sử ngày 17–23/11/2026 và chưa chạy lại full Docker/browser acceptance sau các bản cập nhật tháng 12/2026).*

## Kiến trúc & Cổng dịch vụ

| Thành phần | Chức năng chính | Port mặc định | Port Acceptance |
|---|---|---:|---:|
| **Hotel Service** | Danh mục khách sạn, ảnh, tiện ích, chính sách, duyệt khách sạn | `8000` | `18000` |
| **User Service** | Đăng ký, đăng nhập JWT + Refresh, hồ sơ, đổi mật khẩu, RBAC (`ADMIN`, `PARTNER`, `CUSTOMER`) | `8001` | `18001` |
| **Room Service** | Hạng phòng, phòng vật lý, tạo hàng loạt, giá niêm yết & phòng trống | `8002` | `18002` |
| **Booking Service** | Giữ chỗ 15 phút (`PENDING_PAYMENT`), khóa `sp_getapplock`, tính thuế `Decimal`, xác nhận/hủy/check-out | `8003` | `18003` |
| **Payment Service** | Tạo giao dịch với `X-Idempotency-Key`, OTP 6 số (SHA-256), IPN sandbox, đối soát & hoàn tiền | `8004` | `18004` |
| **Notification Service** | Consumer RabbitMQ + REST fallback khử trùng lặp, email (Mock/SMTP) & lịch sử `IN_APP` | `8005` | `18005` |
| **API Gateway** | Proxy `/api/v1/**`, CORS, `X-Correlation-ID`, `/health`, chặn endpoint nội bộ | `8080` | `18080` |
| **Admin & Partner Portal** | Next.js quản trị hệ thống (`ADMIN`) và quản lý khách sạn/phòng đối tác (`PARTNER`) | `3000` | `13000` |
| **Customer Web** | Next.js tìm kiếm, đặt phòng, checkout/OTP, E-ticket QR, lịch sử & hồ sơ | `3001` | `13001` |
| **SQL Server 2022** | 6 database tách biệt (`*_service`) | `1433` | `11433` |
| **RabbitMQ / UI** | Hàng đợi `notification.*` + DLQ | `5672` / `15672` | `15673` / `15674` |

- Mỗi backend có `/docs` và `/health` (Notification dùng OpenAPI tại `/api/v1/openapi.json`).
- Mọi API nghiệp vụ từ frontend đi qua Gateway `/api/v1`. Gateway chặn truy cập công khai tới `/api/v1/notifications/internal-send`, `/api/v1/bookings/booked-room-ids`, `/api/v1/bookings/release-expired` và tước `X-Internal-Secret` / `X-Internal-Service-Secret` từ client ngoài.

## Khởi chạy hệ thống

### Cách 1: Docker Compose mặc định

Tạo file `.env` từ `.env.example` (điền `SA_PASSWORD`, `RABBITMQ_PASSWORD`, `JWT_SECRET_KEY`, `INTERNAL_SERVICE_SECRET`), sau đó chạy:

```powershell
docker compose up --build -d
docker compose ps
```

### Cách 2: Môi trường Docker Acceptance cô lập (khuyên dùng khi kiểm thử / demo)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infrastructure/New-DockerTestEnvironment.ps1
docker compose --env-file .env.acceptance.local -p luxestay-acceptance config --quiet
docker compose --env-file .env.acceptance.local -p luxestay-acceptance up -d sqlserver rabbitmq db-init
# Trên host Windows cần legacy builder (xem docs/DOCKER_RUNBOOK.md):
powershell -NoProfile -ExecutionPolicy Bypass -File infrastructure/Build-Images.ps1 -LegacyBuilder
docker compose --env-file .env.acceptance.local -p luxestay-acceptance up -d --no-build
```

- `New-DockerTestEnvironment.ps1` sinh secret ngẫu nhiên vào `.env.acceptance.local` (được Git bỏ qua, không ghi đè file sẵn có) với `SEED_DEMO_DATA=1`.
- `db-init` chỉ khởi tạo database chưa tồn tại; database đã có được giữ nguyên. SQL và RabbitMQ dùng named volume theo project — **không chạy `down -v`**.
- Tài khoản demo mặc định khi `SEED_DEMO_DATA=1` (`services/user-service/database_demo_seed.sql`, mật khẩu `123456`): `admin` (`ADMIN`), `partner1` (`PARTNER`), `customer1` (`CUSTOMER`). Có thể nạp thêm dữ liệu khách sạn/phòng/booking mẫu bằng `infrastructure/sqlserver/seed_demo_data.py`. Không dùng dữ liệu/tài khoản demo cho môi trường ngoài.

### Cách 3: Chạy local trên Windows (không dùng container app)

Chuẩn bị `.env` cho từng service từ `.env.example` tương ứng, đảm bảo SQL Server và RabbitMQ sẵn sàng, sau đó dùng các script hỗ trợ tại root:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup-environment.ps1
powershell -ExecutionPolicy Bypass -File .\init-databases-local.ps1
powershell -ExecutionPolicy Bypass -File .\start-services-local.ps1
powershell -ExecutionPolicy Bypass -File .\status-services-local.ps1
# Dừng toàn bộ tiến trình local đã khởi chạy:
powershell -ExecutionPolicy Bypass -File .\stop-services-local.ps1
```

## Kiểm thử

### Kiểm thử offline (không cần SQL Server / Docker)

```powershell
python -m pip install -r requirements.txt
py -3.11 test/run_offline_regressions.py
pnpm.cmd --dir front-end run check-types
node --test front-end/packages/api-client/test/api-client.test.mjs front-end/apps/customer-web/test/hotel-enrichment.test.mjs
```

- `test/run_offline_regressions.py`: chạy 16 suite độc lập (Auth, RBAC, Price Trust, Routing, CORS, Refund, OTP, Security, Bugfix regressions), hiện đạt **16/16 PASS** (89 unittest + 1 script Gateway).
- Frontend: `check-types` đạt **5/5 package** (`@repo/ui`, `@repo/types`, `@repo/api-client`, `admin-dashboard`, `customer-web`), unit test đạt **13/13 PASS** (11 case `@repo/api-client` + 2 case `customer-web`).

### Build frontend & kiểm thử tích hợp trên hạ tầng thật

```powershell
pnpm.cmd --dir front-end --filter customer-web build
pnpm.cmd --dir front-end --filter admin-dashboard build
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1
python test/run_isolated_acceptance.py --allow-test-writes --docker
python test/check_isolated_persistence.py
```

- `run-tests.ps1` chạy tuần tự 6 bài test chuyên sâu (`sp_getapplock` concurrency, payment idempotency, OTP SHA-256, email/XSS, `X-Correlation-ID`, Gateway flow).
- `run_isolated_acceptance.py` và `check_isolated_persistence.py` yêu cầu stack acceptance đang chạy (`11433` / `18080`). Không chạy các script test cũ trực tiếp lên database phát triển.

## Tài liệu tham chiếu

- [Kiến trúc hệ thống, sơ đồ Microservices và giới hạn giao dịch](docs/ACTUAL_ARCHITECTURE.md) *(mốc 17/11/2026)*
- [Ma trận chức năng và phạm vi kiểm thử](docs/AS_IS_FUNCTION_MATRIX.md) *(mốc 17–23/11/2026)*
- [Docker runbook, cấu hình, migrations và xử lý sự cố build](docs/DOCKER_RUNBOOK.md)
- [Báo cáo nghiệm thu & điều kiện đóng băng codebase (lịch sử 23/11/2026)](docs/FINAL_FREEZE_READINESS.md)
