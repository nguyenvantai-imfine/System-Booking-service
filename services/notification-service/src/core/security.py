import ipaddress
import secrets

from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt

from src.core.config import settings

bearer_scheme = HTTPBearer(
    scheme_name="BearerToken",
    description="JWT access token từ User Service",
    auto_error=False,
)


def _candidate_jwt_secrets() -> list[str]:
    configured = settings.JWT_SECRET_KEY.strip()
    return [configured] if configured else []


def get_current_user_identity(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> tuple[int, str]:
    secrets = _candidate_jwt_secrets()
    if not secrets:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Xác thực chưa được cấu hình.",
        )
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Token xác thực không hợp lệ hoặc đã hết hạn.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if credentials is None or not credentials.credentials.strip():
        raise unauthorized

    last_exc: Exception | None = None
    for secret in secrets:
        try:
            payload = jwt.decode(
                credentials.credentials.strip(),
                secret,
                algorithms=[settings.JWT_ALGORITHM],
            )
            if payload.get("type") != "access":
                raise unauthorized
            user_id = int(payload["sub"])
            if user_id <= 0:
                raise unauthorized
            role = str(payload.get("role", "CUSTOMER")).upper()
            return user_id, role
        except (jwt.PyJWTError, KeyError, TypeError, ValueError) as exc:
            last_exc = exc
    raise unauthorized from last_exc


def get_current_user_id(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> int:
    user_id, _ = get_current_user_identity(credentials)
    return user_id


def require_admin(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> int:
    secrets = _candidate_jwt_secrets()
    if not secrets:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Xác thực chưa được cấu hình.",
        )
    if credentials is None or not credentials.credentials.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token xác thực không hợp lệ hoặc đã hết hạn.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    last_exc: Exception | None = None
    for secret in secrets:
        try:
            payload = jwt.decode(
                credentials.credentials.strip(),
                secret,
                algorithms=[settings.JWT_ALGORITHM],
            )
            if payload.get("type") != "access":
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Token xác thực không hợp lệ hoặc đã hết hạn.",
                    headers={"WWW-Authenticate": "Bearer"},
                )
            user_id = int(payload["sub"])
            if user_id <= 0:
                raise ValueError("Invalid user ID")
            if str(payload.get("role", "")).upper() != "ADMIN":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Chỉ Quản trị viên mới được phép gửi thông báo thủ công.",
                )
            return user_id
        except HTTPException:
            raise
        except (jwt.PyJWTError, KeyError, TypeError, ValueError) as exc:
            last_exc = exc
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Token xác thực không hợp lệ hoặc đã hết hạn.",
        headers={"WWW-Authenticate": "Bearer"},
    ) from last_exc


def _is_trusted_internal_host(client_host: str | None) -> bool:
    if not client_host or client_host == "testclient":
        return True
    raw_cidrs = settings.TRUSTED_INTERNAL_CIDRS.strip()
    if not raw_cidrs:
        return True
    try:
        ip = ipaddress.ip_address(client_host)
    except ValueError:
        return False
    for entry in raw_cidrs.split(","):
        cidr = entry.strip()
        if not cidr:
            continue
        try:
            if ip in ipaddress.ip_network(cidr, strict=False):
                return True
        except ValueError:
            continue
    return False


def require_internal_service(
    request: Request,
    x_internal_secret: str | None = Header(
        default=None,
        alias="X-Internal-Secret",
    ),
) -> None:
    configured_secret = settings.INTERNAL_SERVICE_SECRET.strip()
    if (
        not configured_secret
        or not x_internal_secret
        or not secrets.compare_digest(x_internal_secret, configured_secret)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Dịch vụ nội bộ chưa được xác thực.",
        )
    client_host = request.client.host if request.client else None
    if not _is_trusted_internal_host(client_host):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Nguồn gọi nội bộ không nằm trong dải mạng tin cậy.",
        )
