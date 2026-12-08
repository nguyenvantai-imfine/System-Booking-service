"""
dependencies.py - Các dependency xác thực và phân quyền cho Payment Service.
Bao gồm: Xác thực JWT Bearer Token, kiểm tra quyền Admin, cung cấp DB session.
"""
import secrets
from typing import Optional
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import jwt

from src.core.database import get_db
from src.core.config import settings
from src.core.security import decode_token

# Scheme xác thực Bearer token
security_scheme = HTTPBearer(
    scheme_name="BearerToken",
    description="JWT Bearer token từ User Service (format: `Bearer <token>`)",
    auto_error=False,
)


def get_current_user_payload(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
) -> dict:
    """
    Xác thực JWT token từ Header Authorization: Bearer <token>.
    Trích xuất payload chứa sub (user_id) và role.
    """
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Yêu cầu xác thực: Vui lòng cung cấp Bearer token trong header Authorization.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials.strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token xác thực không được để trống.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not settings.JWT_SECRET_KEY.strip():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="JWT authentication is not configured.",
        )

    try:
        payload = decode_token(token)

        # Kiểm tra loại token nếu có
        token_type = payload.get("type")
        if token_type and token_type != "access":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Loại token không hợp lệ (yêu cầu access token).",
                headers={"WWW-Authenticate": "Bearer"},
            )

        if not payload.get("sub"):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token không chứa thông tin định danh người dùng.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        return payload

    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token đã hết hạn. Vui lòng đăng nhập lại.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token không hợp lệ hoặc đã hết hạn.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except (ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Định dạng token không hợp lệ.",
            headers={"WWW-Authenticate": "Bearer"},
        )


def require_admin(
    payload: dict = Depends(get_current_user_payload),
) -> dict:
    """
    Kiểm tra vai trò người dùng trong JWT token phải là ADMIN.
    """
    role = str(payload.get("role", "")).upper()
    if role != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ Quản trị viên (Admin) mới có quyền thực hiện thao tác này.",
        )
    return payload


def require_admin_or_internal_service(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
    x_internal_service_secret: Optional[str] = Header(
        default=None,
        alias="X-Internal-Service-Secret",
    ),
) -> dict:
    """Cho phép Admin (JWT) hoặc dịch vụ nội bộ (X-Internal-Service-Secret) gọi API đối soát/hoàn tiền."""
    configured = settings.INTERNAL_SERVICE_SECRET.strip()
    if (
        configured
        and x_internal_service_secret
        and secrets.compare_digest(x_internal_service_secret.strip(), configured)
    ):
        return {"sub": "0", "role": "SERVICE"}
    payload = get_current_user_payload(credentials)
    return require_admin(payload)


__all__ = [
    "get_db",
    "get_current_user_payload",
    "require_admin",
    "require_admin_or_internal_service",
]
