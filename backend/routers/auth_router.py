"""Authentication, User Creation, Logout, Profile Management, and RBAC Role Assignment."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from auth import (
    ROLE_PERMISSIONS,
    create_access_token,
    get_current_user,
    hash_password,
    require_permission,
    verify_password,
)
from database import get_db
from models import RevokedToken, User
from schemas import (
    AdminCreateUserRequest,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    UserRoleUpdateRequest,
    serialize_user,
)

router = APIRouter(prefix="/api", tags=["Authentication & Users"])


@router.post("/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower().strip()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This account has been deactivated by an administrator.")

    token, _ = create_access_token(user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": serialize_user(user),
    }


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email_clean = payload.email.lower().strip()
    if db.query(User).filter(User.email == email_clean).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="An account with this email already exists.")

    user = User(
        full_name=payload.fullName.strip(),
        company_name=payload.companyName.strip(),
        email=email_clean,
        password_hash=hash_password(payload.password),
        role=payload.role,
        department="Operations",
        phone="",
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token, _ = create_access_token(user)
    return {"access_token": token, "token_type": "bearer", "user": serialize_user(user)}


@router.post("/auth/logout")
def logout(ctx: tuple[User, dict] = Depends(get_current_user), db: Session = Depends(get_db)):
    _, token_payload = ctx
    jti = token_payload.get("jti")
    if jti and not db.query(RevokedToken).filter(RevokedToken.jti == jti).first():
        db.add(RevokedToken(jti=jti))
        db.commit()
    return {"message": "Logged out safely. Session token invalidated."}


@router.get("/auth/me")
def get_me(ctx: tuple[User, dict] = Depends(get_current_user)):
    user, _ = ctx
    return {
        "user": serialize_user(user),
        "permissions": sorted(ROLE_PERMISSIONS.get(user.role, set())),
    }


@router.put("/auth/profile")
def update_profile(
    payload: ProfileUpdateRequest,
    ctx: tuple[User, dict] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = ctx
    user.full_name = payload.fullName.strip()
    user.company_name = payload.companyName.strip()
    user.phone = payload.phone.strip()
    user.department = payload.department.strip() or "Operations"
    if payload.newPassword:
        user.password_hash = hash_password(payload.newPassword)

    db.commit()
    db.refresh(user)
    return serialize_user(user)


@router.get("/users")
def list_users(
    _admin: User = Depends(require_permission("manage_users")),
    db: Session = Depends(get_db),
):
    users = db.query(User).order_by(User.id.asc()).all()
    return [serialize_user(u) for u in users]


@router.post("/users", status_code=status.HTTP_201_CREATED)
def admin_create_user(
    payload: AdminCreateUserRequest,
    admin: User = Depends(require_permission("manage_users")),
    db: Session = Depends(get_db),
):
    email_clean = payload.email.lower().strip()
    if db.query(User).filter(User.email == email_clean).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A user with this email already exists.")

    user = User(
        full_name=payload.fullName.strip(),
        email=email_clean,
        password_hash=hash_password(payload.password),
        role=payload.role,
        company_name=admin.company_name or "Acme Retail",
        department=payload.department.strip() or "Operations",
        phone=payload.phone.strip(),
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return serialize_user(user)


@router.patch("/users/{user_id}/role")
def update_user_role(
    user_id: int,
    payload: UserRoleUpdateRequest,
    admin: User = Depends(require_permission("manage_users")),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target user not found.")

    if target.id == admin.id and payload.role != "admin":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot remove your own Administrator role while signed in.")

    target.role = payload.role
    if payload.isActive is not None:
        if target.id == admin.id and not payload.isActive:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot deactivate your own active session.")
        target.is_active = payload.isActive

    db.commit()
    db.refresh(target)
    return serialize_user(target)
