from datetime import datetime, timezone
from typing import Optional, List, Dict, Any
import re
from pydantic import BaseModel, Field, field_serializer, field_validator

class SendNotificationRequest(BaseModel):
    loai_thong_bao: str # BOOKING_CONFIRMED, PAYMENT_SUCCESS, BOOKING_CANCELLED, SYSTEM
    nguoi_nhan: str = Field(min_length=3, max_length=150)
    kenh_gui: str = "EMAIL"
    id_tai_khoan: Optional[int] = None
    ma_booking: Optional[str] = None
    du_lieu: Dict[str, Any] = Field(default_factory=dict)

    @field_validator("nguoi_nhan")
    @classmethod
    def validate_recipient(cls, value: str) -> str:
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Người nhận phải là địa chỉ email hợp lệ.")
        return value

class NoiDungResponse(BaseModel):
    id_noi_dung: int
    tieu_de: str
    noi_dung_html: str
    noi_dung_text: Optional[str] = None
    du_lieu_dinh_kem: Optional[str] = None

    class Config:
        from_attributes = True

class ThongBaoResponse(BaseModel):
    id_thong_bao: int
    id_tai_khoan: Optional[int] = None
    loai_thong_bao: str
    kenh_gui: str
    nguoi_nhan: str
    trang_thai: str
    is_read: bool = False
    ma_booking: Optional[str] = None
    ngay_tao: datetime
    ngay_gui: Optional[datetime] = None
    ghi_chu_loi: Optional[str] = None
    noi_dung: Optional[NoiDungResponse] = None

    class Config:
        from_attributes = True

    @field_serializer("ngay_tao", "ngay_gui")
    def serialize_utc_datetime(self, value: Optional[datetime]) -> Optional[str]:
        if value is None:
            return None
        dt = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
        return dt.isoformat().replace("+00:00", "Z")

class PaginatedNotifications(BaseModel):
    items: List[ThongBaoResponse]
    total: int
    page: int
    page_size: int
    total_pages: int

class NotificationStats(BaseModel):
    total_notifications: int
    sent_count: int
    failed_count: int
    pending_count: int
