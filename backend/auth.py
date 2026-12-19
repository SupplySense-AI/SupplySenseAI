"""JWT authentication, bcrypt password hashing, token revocation, and RBAC permission guards."""

import os
import uuid
from datetime import datetime, timedelta, timezone
from typing import Callable, Iterable
import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from database import get_db
from models import RevokedToken, User

SECRET_KEY = os.getenv("JWT_SECRET_KEY", "supplysense-ai-local-dev-secret-2026")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "480"))

bearer_scheme = HTTPBearer(auto_error=False)

ROLE_PERMISSIONS = {
    "admin": {
        "manage_users",
        "manage_products",
        "manage_suppliers",
        "manage_inventory",
        "record_movements",
        "import_sales",
        "prepare_data",
        "view_forecasts",
        "view_all",
    },
    "inventory_manager": {
        "manage_products",
        "manage_inventory",
        "record_movements",
        "prepare_data",
        "view_forecasts",
        "view_all",
    },
    "purchasing_officer": {
        "manage_suppliers",
        "view_forecasts",
        "view_all",
    },
    "data_import": {
        "import_sales",
        "prepare_data",
        "view_forecasts",
        "view_all",
    },
}


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user: User) -> tuple[str, str]:
    jti = str(uuid.uuid4())
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "jti": jti,
        "exp": expire,
    }
    token = jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)
    return token, jti


def decode_token(token: str) -> dict:
    try:
        return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired. Please log in again.")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid authentication token.")


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> tuple[User, dict]:
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    payload = decode_token(credentials.credentials)
    jti = payload.get("jti")
    if not jti:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Malformed authentication token.")

    revoked = db.query(RevokedToken).filter(RevokedToken.jti == jti).first()
    if revoked:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session has been logged out.")

    user_id = payload.get("sub")
    user = db.query(User).filter(User.id == int(user_id)).first() if user_id else None
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User account unavailable or inactive.")

    return user, payload


def require_permission(permission: str) -> Callable:
    """Enforce backend RBAC permission checks."""
    def dependency(ctx: tuple[User, dict] = Depends(get_current_user)) -> User:
        user, _ = ctx
        perms = ROLE_PERMISSIONS.get(user.role, set())
        if permission not in perms:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied: role '{user.role}' lacks '{permission}' permission.",
            )
        return user

    return dependency


def require_roles(allowed_roles: Iterable[str]) -> Callable:
    allowed = set(allowed_roles)

    def dependency(ctx: tuple[User, dict] = Depends(get_current_user)) -> User:
        user, _ = ctx
        if user.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access restricted. Required role: {', '.join(sorted(allowed))}.",
            )
        return user

    return dependency
