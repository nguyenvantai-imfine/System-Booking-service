"""
images.py - Endpoints Nhóm 2: Quản lý Hình Ảnh Khách Sạn

  POST   /hotels/{hotel_id}/images/                     → Thêm danh sách ảnh
  PUT    /hotels/{hotel_id}/images/{image_id}/primary   → Đặt làm ảnh đại diện (chỉ 1 ảnh chính)
  DELETE /hotels/{hotel_id}/images/{image_id}           → Xóa ảnh
"""
import os
import re
import uuid
from pathlib import Path
from typing import List

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from src.api.dependencies import get_current_partner_id, get_db
from src.schemas.hotel_schema import HinhAnhCreate, HinhAnhResponse
from src.services.hotel_service import ImageService

MAX_IMAGE_BYTES = 5 * 1024 * 1024
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR") or (Path(__file__).resolve().parents[4] / "uploads" / "hotels"))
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


upload_router = APIRouter(prefix="/hotels", tags=["🖼️ Hình Ảnh Khách Sạn"])


@upload_router.post(
    "/images/upload",
    summary="Tải ảnh khách sạn từ máy",
    description="Upload file ảnh (JPG/PNG/WebP/GIF, tối đa 5MB) cho Partner/Admin và trả về đường dẫn ảnh.",
)
async def upload_hotel_image(
    file: UploadFile = File(...),
    _partner_id: int = Depends(get_current_partner_id),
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
    return {"url": f"/api/v1/hotels/uploads/{filename}"}


@upload_router.get(
    "/uploads/{filename}",
    summary="Lấy tệp ảnh khách sạn đã tải lên",
)
def get_uploaded_hotel_image(filename: str):
    if not FILENAME_RE.match(filename):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy ảnh.")
    file_path = UPLOAD_DIR / filename
    if not file_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy ảnh.")
    return FileResponse(file_path, media_type=MEDIA_TYPES[file_path.suffix.lower()])


router = APIRouter(
    prefix="/hotels/{hotel_id}/images",
    tags=["🖼️ Hình Ảnh Khách Sạn"],
)


# ──────────────────────────────────────────────────────────────────────────────
# POST /hotels/{hotel_id}/images/ — Thêm danh sách ảnh
# ──────────────────────────────────────────────────────────────────────────────
@router.post(
    "/",
    response_model=List[HinhAnhResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Thêm danh sách ảnh cho khách sạn",
    description=(
        "Thêm một hoặc nhiều ảnh vào khách sạn. "
        "Nếu ảnh được đánh dấu `la_anh_chinh=true`, hệ thống tự động bỏ cờ ảnh chính cũ "
        "và đặt ảnh mới làm đại diện (chỉ duy nhất 1 ảnh chính tại mọi thời điểm)."
    ),
)
async def add_images(
    hotel_id: int,
    images: List[HinhAnhCreate],
    db: Session = Depends(get_db),
    partner_id: int = Depends(get_current_partner_id),
):
    return await ImageService.add_images(
        db=db,
        id_khach_san=hotel_id,
        images_in=images,
        partner_id=partner_id,
    )


# ──────────────────────────────────────────────────────────────────────────────
# PUT /hotels/{hotel_id}/images/{image_id}/primary — Đặt ảnh đại diện
# ──────────────────────────────────────────────────────────────────────────────
@router.put(
    "/{image_id}/primary",
    response_model=HinhAnhResponse,
    summary="Đặt ảnh làm ảnh đại diện",
    description=(
        "Đặt ảnh `image_id` làm ảnh đại diện (primary) của khách sạn. "
        "Hệ thống tự động bỏ cờ `la_anh_chinh` của ảnh cũ, đảm bảo chỉ 1 ảnh chính."
    ),
)
async def set_primary_image(
    hotel_id: int,
    image_id: int,
    db: Session = Depends(get_db),
    partner_id: int = Depends(get_current_partner_id),
):
    return await ImageService.set_primary(
        db=db,
        id_khach_san=hotel_id,
        id_hinh_anh=image_id,
        partner_id=partner_id,
    )


# ──────────────────────────────────────────────────────────────────────────────
# DELETE /hotels/{hotel_id}/images/{image_id} — Xóa ảnh
# ──────────────────────────────────────────────────────────────────────────────
@router.delete(
    "/{image_id}",
    status_code=status.HTTP_200_OK,
    summary="Xóa ảnh khách sạn",
    description="Xóa vĩnh viễn ảnh có `image_id` khỏi khách sạn. Chỉ partner sở hữu mới có quyền.",
)
async def delete_image(
    hotel_id: int,
    image_id: int,
    db: Session = Depends(get_db),
    partner_id: int = Depends(get_current_partner_id),
):
    return await ImageService.delete_image(
        db=db,
        id_khach_san=hotel_id,
        id_hinh_anh=image_id,
        partner_id=partner_id,
    )
