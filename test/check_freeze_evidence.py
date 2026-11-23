"""Freeze QA: isolated SQL assertions, real event replay, and bounded read load.

Invoked by the browser/integration runners; never loads developer dotenv files.
"""
import concurrent.futures
from datetime import date, timedelta
import hashlib
import json
import math
import statistics
import subprocess
import sys
import time

import httpx
import pika

from run_isolated_acceptance import CONFIG, ROOT, connect


def guard():
    if CONFIG.get("MSSQL_PORT") != "11433" or CONFIG.get("GATEWAY_PORT") != "18080":
        raise RuntimeError("Refusing non-acceptance configuration")
    hostname = subprocess.check_output(
        ["docker", "inspect", "--format", "{{.Config.Hostname}}", "luxestay-acceptance-sqlserver-1"],
        text=True,
    ).strip()
    with connect("master") as db:
        if db.execute("SELECT @@SERVERNAME").fetchone()[0].lower() != hostname.lower():
            raise RuntimeError("Acceptance SQL container identity mismatch")


def assert_state(resource, resource_id, expected):
    if resource not in ("room", "booking"):
        raise ValueError("Unsupported SQL probe")
    table, key = ("phong", "id_phong") if resource == "room" else ("dat_phong", "id_dat_phong")
    with connect(resource + "_service") as db:
        row = db.execute(f"SELECT trang_thai FROM {table} WHERE {key}=?", int(resource_id)).fetchone()
    assert row and row[0] == expected, "UI mutation did not persist the expected SQL state"


def verify_ui(check, messages):
    guard()
    fixture = json.loads((ROOT / "logs/freeze-ui-fixture.json").read_text(encoding="utf-8"))
    bid, code, txn = fixture["booking_id"], fixture["booking_code"], fixture["transaction"]
    with connect("booking_service") as db:
        booking = db.execute("SELECT ma_booking,id_tai_khoan,id_khach_san,trang_thai FROM dat_phong WHERE id_dat_phong=?", bid).fetchone()
        journal = {row[0] for row in db.execute("SELECT trang_thai_moi FROM nhat_ky_trang_thai_booking WHERE id_dat_phong=?", bid)}
    assert booking and booking[0] == code and booking[2] == fixture["hotel_id"] and booking[3] == "CANCELLED"
    assert {"PENDING_PAYMENT", "CONFIRMED", "CANCELLED"} <= journal
    assert_state("room", fixture["room_id"], "AVAILABLE")
    check("Freeze UI: SQL journal preserves Customer hold, OTP confirmation and Admin cancellation", True)
    with connect("payment_service") as db:
        payments = db.execute("SELECT id_dat_phong,ma_booking,trang_thai FROM thanh_toan WHERE ma_giao_dich_gateway=?", txn).fetchall()
        otp = db.execute("SELECT otp_code,da_su_dung FROM giao_dich_otp WHERE ma_giao_dich_gateway=?", txn).fetchone()
    assert len(payments) == 1 and tuple(payments[0]) == (bid, code, "SUCCESS")
    assert otp and len(otp[0]) == 64 and all(c in "0123456789abcdef" for c in otp[0]) and otp[1]
    check("Freeze UI: sandbox Payment SUCCESS remains unique; consumed OTP is hashed in SQL", True)

    required = {"OTP", "PAYMENT_SUCCESS", "BOOKING_CONFIRMED", "BOOKING_CANCELLED"}
    deadline = time.monotonic() + 15
    while True:
        with connect("notification_service") as db:
            notices = db.execute(
                "SELECT n.id_thong_bao,n.loai_thong_bao,n.id_tai_khoan,n.event_key,n.trang_thai,c.du_lieu_dinh_kem "
                "FROM thong_bao n JOIN noi_dung_thong_bao c ON c.id_thong_bao=n.id_thong_bao WHERE n.ma_booking=?", code,
            ).fetchall()
        if len(notices) == 4 and {r[1] for r in notices} == required and all(r[4] == "SENT" for r in notices):
            break
        if time.monotonic() >= deadline:
            raise AssertionError("Expected four completed notifications for the UI booking")
        time.sleep(0.2)
    assert all(r[2] == booking[1] and r[3] and len(r[3]) == 64 for r in notices)
    otp_notice = next(r for r in notices if r[1] == "OTP")
    assert "****" in json.loads(otp_notice[5])["otp_code"]
    with httpx.Client(base_url="http://127.0.0.1:18080/api/v1", timeout=15) as client:
        auth = client.post("/auth/login", json={"ten_dang_nhap_hoac_email": "customer1", "mat_khau": "123456"})
        auth.raise_for_status()
        token = auth.json()["access_token"]
        history = client.get("/notifications", params={"booking_code": code}, headers={"Authorization": "Bearer " + token})
        history.raise_for_status()
        assert {n["id_thong_bao"] for n in history.json()["items"]} == {r[0] for r in notices}
    check("Freeze UI: four real event notifications belong to the booking owner and appear in personal history", True)

    # Replay this real non-OTP event over both existing transports. No raw OTP is saved.
    event = next(r for r in notices if r[1] == "PAYMENT_SUCCESS")
    payload = json.loads(event[5])
    queue = "notification.payment.success"
    body = json.dumps(payload, ensure_ascii=False).encode()
    assert hashlib.sha256(queue.encode() + b"\0" + body).hexdigest() == event[3]
    before_emails = len(messages)
    with httpx.Client(timeout=15) as client:
        for _ in range(2):
            response = client.post("http://127.0.0.1:18080/api/v1/notifications/internal-send", json={
                "loai_thong_bao": "PAYMENT_SUCCESS", "id_tai_khoan": booking[1],
                "nguoi_nhan": payload["email"], "ma_booking": code, "du_lieu": payload,
            }, headers={"X-Internal-Secret": CONFIG["INTERNAL_SERVICE_SECRET"], "X-Notification-Event-Key": event[3]})
            response.raise_for_status()
            assert response.json()["id_thong_bao"] == event[0]
        connection = pika.BlockingConnection(pika.ConnectionParameters(
            "127.0.0.1", 15673, credentials=pika.PlainCredentials(CONFIG["RABBITMQ_USER"], CONFIG["RABBITMQ_PASSWORD"]),
        ))
        try:
            channel = connection.channel()
            channel.confirm_delivery()
            for _ in range(2):
                channel.basic_publish(exchange="", routing_key=queue, body=body, mandatory=True)
        finally:
            connection.close()
        time.sleep(1)
        for _ in range(30):
            state = client.get("http://127.0.0.1:15674/api/queues/%2F/" + queue,
                               auth=(CONFIG["RABBITMQ_USER"], CONFIG["RABBITMQ_PASSWORD"]))
            state.raise_for_status()
            if state.json()["messages"] == 0:
                break
            time.sleep(0.2)
        else:
            raise AssertionError("Replayed event queue did not drain")
    with connect("notification_service") as db:
        count = db.execute("SELECT COUNT(*) FROM thong_bao WHERE ma_booking=?", code).fetchone()[0]
    assert count == 4 and len(messages) == before_emails
    check("Freeze UI: replay actual Payment event twice via REST and twice via RabbitMQ adds no notification/email", True)


def run_load():
    guard()
    fixture = json.loads((ROOT / "logs/freeze-ui-fixture.json").read_text(encoding="utf-8"))
    params = {"hotel_id": fixture["hotel_id"], "check_in": (date.today() + timedelta(days=120)).isoformat(),
              "check_out": (date.today() + timedelta(days=122)).isoformat()}
    def inventory():
        with connect("room_service") as db:
            return tuple(db.execute("SELECT (SELECT COUNT_BIG(*) FROM phong),(SELECT COUNT_BIG(*) FROM loai_phong),(SELECT SUM(so_luong_phong) FROM loai_phong)").fetchone())
    before = inventory()
    results = []
    # One warmup outside the measured batches; real Room -> Booking availability read.
    with httpx.Client(base_url="http://127.0.0.1:18080", timeout=20, limits=httpx.Limits(max_connections=20)) as client:
        warmup = client.get("/api/v1/rooms/available", params=params)
        warmup.raise_for_status()
        assert {r["id_phong"] for r in warmup.json()} == {fixture["room_id"]}
        for concurrency in (1, 10, 20):
            def request(_):
                start = time.perf_counter()
                try:
                    response = client.get("/api/v1/rooms/available", params=params)
                    correct = response.status_code == 200 and {r["id_phong"] for r in response.json()} == {fixture["room_id"]}
                    return response.status_code, (time.perf_counter() - start) * 1000, correct
                except (httpx.HTTPError, ValueError):
                    return 0, (time.perf_counter() - start) * 1000, False
            start = time.perf_counter()
            with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as pool:
                responses = list(pool.map(request, range(concurrency)))
            latency = sorted(r[1] for r in responses)
            result = {"concurrency": concurrency, "requests": len(responses), "success": sum(r[2] for r in responses),
                      "failures": sum(not r[2] for r in responses), "server_errors": sum(r[0] >= 500 for r in responses),
                      "transport_errors": sum(r[0] == 0 for r in responses), "wall_ms": round((time.perf_counter() - start) * 1000, 2),
                      "latency_ms": {"mean": round(statistics.mean(latency), 2), "p50": round(statistics.median(latency), 2),
                                     "p95": round(latency[math.ceil(len(latency) * .95) - 1], 2), "max": round(max(latency), 2)}}
            results.append(result)
            print(json.dumps(result), flush=True)
    after = inventory()
    passed = before == after and all(r["failures"] == 0 for r in results)
    (ROOT / "logs/freeze-read-load.json").write_text(json.dumps({"status": "PASS" if passed else "FAIL",
        "endpoint": "GET /api/v1/rooms/available", "scope": "new one-room fixture plus Booking overlap dependency; not capacity certification",
        "batches": results, "inventory_unchanged": before == after}, indent=2), encoding="utf-8")
    return 0 if passed else 1


if __name__ == "__main__":
    if sys.argv[1:] == ["load"]:
        raise SystemExit(run_load())
    if len(sys.argv) != 4:
        raise SystemExit("Usage: check_freeze_evidence.py load | room|booking ID EXPECTED_STATE")
    guard()
    assert_state(sys.argv[1], sys.argv[2], sys.argv[3])
