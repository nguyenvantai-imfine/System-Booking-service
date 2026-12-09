import os
import re
import uuid
from pathlib import Path
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from src.core.database import get_db
from src.models import TaiKhoanModel, VaiTroEnum
from src.schemas.user_schema import TaiKhoanResponse, NguoiDungUpdate, UserActionResponse, ChangePasswordRequest
from src.services.user_service import UserService
from src.api.dependencies import get_current_user

router = APIRouter(prefix="/users", tags=["👤 Quản lý Tài khoản Cá nhân"])

MAX_IMAGE_BYTES = 5 * 1024 * 1024
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR") or (Path(__file__).resolve().parents[4] / "uploads" / "avatars"))
FILENAME_RE = re.compile(r"^[a-f0-9]{32}\.(jpg|png|gif|webp)$")
MEDIA_TYPES = {".jpg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp"}


def _detect_image_ext(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return ".gif"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    return None

@router.get(
    "/me",
    response_model=TaiKhoanResponse,
    summary="Lấy thông tin tài khoản đang đăng nhập",
    description="Trả về thông tin tài khoản và profile cá nhân từ JWT token.",
)
def get_my_info(
    current_user: TaiKhoanModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return UserService.get_me(db, current_user.id_tai_khoan)

@router.put(
    "/me",
    response_model=TaiKhoanResponse,
    summary="Cập nhật hồ sơ cá nhân",
    description="Cập nhật họ tên, ngày sinh, giới tính, địa chỉ, số điện thoại, avatar, CCCD.",
)
def update_my_profile(
    req: NguoiDungUpdate,
    current_user: TaiKhoanModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return UserService.update_profile(db, current_user.id_tai_khoan, req)

@router.post(
    "/me/avatar/upload",
    summary="Tải ảnh đại diện từ máy",
    description="Upload ảnh đại diện (JPG/PNG/WebP/GIF, tối đa 5MB) và trả về đường dẫn ảnh.",
)
async def upload_my_avatar(
    file: UploadFile = File(...),
    _current_user: TaiKhoanModel = Depends(get_current_user),
):
    data = await file.read(MAX_IMAGE_BYTES + 1)
    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Tệp ảnh rỗng.")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ảnh vượt quá giới hạn 5MB.")
    ext = _detect_image_ext(data)
    if not ext:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Chỉ hỗ trợ tệp ảnh JPG, PNG, WebP hoặc GIF.",
        )
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}{ext}"
    (UPLOAD_DIR / filename).write_bytes(data)
    return {"url": f"/api/v1/users/uploads/avatars/{filename}"}

@router.get(
    "/uploads/avatars/{filename}",
    summary="Lấy ảnh đại diện đã tải lên",
)
def get_uploaded_avatar(filename: str):
    if not FILENAME_RE.match(filename):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy ảnh.")
    file_path = UPLOAD_DIR / filename
    if not file_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy ảnh.")
    return FileResponse(file_path, media_type=MEDIA_TYPES[file_path.suffix.lower()])

@router.put(
    "/me/password",
    response_model=UserActionResponse,
    summary="Đổi mật khẩu cá nhân",
    description="Xác thực mật khẩu hiện tại và cập nhật mật khẩu mới.",
)
def change_my_password(
    req: ChangePasswordRequest,
    current_user: TaiKhoanModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return UserService.change_password(db, current_user.id_tai_khoan, req)

@router.delete(
    "/me",
    response_model=UserActionResponse,
    summary="Xóa tài khoản cá nhân",
    description="Người dùng tự xóa vĩnh viễn tài khoản của chính mình khỏi hệ thống.",
)
def delete_my_account(
    current_user: TaiKhoanModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return UserService.delete_user_self(db, current_user.id_tai_khoan)

@router.get(
    "/{user_id}",
    response_model=TaiKhoanResponse,
    summary="Tìm kiếm thông tin người dùng theo ID",
    description="Lấy thông tin tài khoản và profile cơ bản theo id_tai_khoan.",
)
def get_user_by_id(
    user_id: int,
    current_user: TaiKhoanModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.id_tai_khoan != user_id and current_user.vai_tro != VaiTroEnum.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền truy cập thông tin của tài khoản khác.",
        )
    return UserService.get_me(db, user_id)

