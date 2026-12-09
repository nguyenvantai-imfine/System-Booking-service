from typing import Optional, List
from sqlalchemy.orm import Session, selectinload
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException, status
from src.models import TaiKhoanModel, NguoiDungModel, VaiTroEnum, TrangThaiTaiKhoanEnum
from src.schemas.user_schema import (
    NguoiDungProfile,
    NguoiDungUpdate,
    TaiKhoanResponse,
    UserPaginatedResponse,
    UserActionResponse,
    ChangePasswordRequest,
)
from src.schemas.auth_schema import RegisterRequest
from src.core.security import hash_password, verify_password

class UserService:

    @staticmethod
    def _to_response(u: TaiKhoanModel) -> TaiKhoanResponse:
        p = u.nguoi_dung
        profile = None
        if p:
            profile = NguoiDungProfile(
                id_nguoi_dung=p.id_nguoi_dung,
                ho=p.ho,
                ten=p.ten,
                ho_va_ten=p.ho_va_ten,
                ngay_sinh=p.ngay_sinh,
                gioi_tinh=p.gioi_tinh,
                dia_chi=p.dia_chi,
                avatar=p.avatar,
                cccd=p.cccd,
            )
        return TaiKhoanResponse(
            id_tai_khoan=u.id_tai_khoan,
            ten_dang_nhap=u.ten_dang_nhap,
            email=u.email,
            sdt=u.sdt,
            vai_tro=u.vai_tro,
            trang_thai=u.trang_thai,
            ngay_tao=u.ngay_tao,
            profile=profile,
            nguoi_dung=profile,
        )

    @staticmethod
    def get_me(db: Session, user_id: int) -> TaiKhoanResponse:
        user = (
            db.query(TaiKhoanModel)
            .options(selectinload(TaiKhoanModel.nguoi_dung))
            .filter(TaiKhoanModel.id_tai_khoan == user_id)
            .first()
        )
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy tài khoản người dùng.",
            )
        return UserService._to_response(user)

    @staticmethod
    def update_profile(db: Session, user_id: int, req: NguoiDungUpdate) -> TaiKhoanResponse:
        user = (
            db.query(TaiKhoanModel)
            .options(selectinload(TaiKhoanModel.nguoi_dung))
            .filter(TaiKhoanModel.id_tai_khoan == user_id)
            .first()
        )
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy tài khoản người dùng.",
            )

        updates = req.model_dump(exclude_unset=True)
        if "sdt" in updates:
            user.sdt = updates["sdt"]

        p = user.nguoi_dung
        if not p:
            p = NguoiDungModel(id_tai_khoan=user.id_tai_khoan)
            db.add(p)

        for field in ("ho", "ten", "ngay_sinh", "gioi_tinh", "dia_chi", "avatar", "cccd"):
            if field in updates:
                setattr(p, field, updates[field])

        db.commit()
        db.refresh(user)
        return UserService._to_response(user)

    @staticmethod
    def change_password(db: Session, user_id: int, req: ChangePasswordRequest) -> UserActionResponse:
        user = db.query(TaiKhoanModel).filter(TaiKhoanModel.id_tai_khoan == user_id).first()
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy tài khoản người dùng.",
            )
        if not verify_password(req.mat_khau_cu, user.mat_khau_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mật khẩu hiện tại không chính xác.",
            )
        if req.mat_khau_moi == req.mat_khau_cu:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mật khẩu mới phải khác mật khẩu hiện tại.",
            )
        user.mat_khau_hash = hash_password(req.mat_khau_moi)
        db.commit()
        return UserActionResponse(
            message="Đổi mật khẩu thành công.",
            id_tai_khoan=user.id_tai_khoan,
            success=True,
        )

    @staticmethod
    def get_users_admin(
        db: Session,
        role: Optional[VaiTroEnum] = None,
        status_val: Optional[TrangThaiTaiKhoanEnum] = None,
        keyword: Optional[str] = None,
        page: int = 1,
        page_size: int = 20,
    ) -> UserPaginatedResponse:
        query = db.query(TaiKhoanModel).options(selectinload(TaiKhoanModel.nguoi_dung))

        if role:
            query = query.filter(TaiKhoanModel.vai_tro == role)
        if status_val:
            query = query.filter(TaiKhoanModel.trang_thai == status_val)
        if keyword:
            kw_clean = keyword.strip()
            kw = f"%{kw_clean}%"
            conditions = [
                TaiKhoanModel.ten_dang_nhap.ilike(kw),
                TaiKhoanModel.email.ilike(kw),
                TaiKhoanModel.sdt.ilike(kw),
                NguoiDungModel.ho.ilike(kw),
                NguoiDungModel.ten.ilike(kw),
                (func.coalesce(NguoiDungModel.ho, "") + " " + func.coalesce(NguoiDungModel.ten, "")).ilike(kw),
            ]
            if kw_clean.isdigit():
                numeric_id = int(kw_clean)
                if numeric_id <= 2_147_483_647:
                    conditions.append(TaiKhoanModel.id_tai_khoan == numeric_id)
            query = query.join(TaiKhoanModel.nguoi_dung, isouter=True).filter(or_(*conditions))

        total = query.count()
        # Lưu ý: MSSQL bắt buộc order_by trước khi offset/limit
        items = (
            query.order_by(TaiKhoanModel.id_tai_khoan.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
            .all()
        )

        total_pages = (total + page_size - 1) // page_size if total > 0 else 0

        return UserPaginatedResponse(
            items=[UserService._to_response(u) for u in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    @staticmethod
    def change_user_status(
        db: Session,
        user_id: int,
        new_status: TrangThaiTaiKhoanEnum,
        current_admin_id: Optional[int] = None,
    ) -> TaiKhoanResponse:
        user = (
            db.query(TaiKhoanModel)
            .options(selectinload(TaiKhoanModel.nguoi_dung))
            .filter(TaiKhoanModel.id_tai_khoan == user_id)
            .first()
        )
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Không tìm thấy người dùng có ID #{user_id}.",
            )

        if new_status != TrangThaiTaiKhoanEnum.ACTIVE:
            if current_admin_id is not None and user.id_tai_khoan == current_admin_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Quản trị viên không thể tự khóa tài khoản của chính mình.",
                )
            if user.ten_dang_nhap.lower() == "admin" and user.vai_tro == VaiTroEnum.ADMIN:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Không thể khóa tài khoản Quản trị viên hệ thống (admin) mặc định.",
                )

        user.trang_thai = new_status
        db.commit()
        db.refresh(user)
        return UserService._to_response(user)

    @staticmethod
    def change_password(db: Session, user_id: int, req: ChangePasswordRequest) -> UserActionResponse:
        user = db.query(TaiKhoanModel).filter(TaiKhoanModel.id_tai_khoan == user_id).first()
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy tài khoản người dùng.",
            )
        if not verify_password(req.mat_khau_cu, user.mat_khau_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mật khẩu hiện tại không chính xác.",
            )
        if req.mat_khau_moi == req.mat_khau_cu:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mật khẩu mới phải khác mật khẩu hiện tại.",
            )
        user.mat_khau_hash = hash_password(req.mat_khau_moi)
        db.commit()
        return UserActionResponse(
            message="Đổi mật khẩu thành công.",
            id_tai_khoan=user.id_tai_khoan,
            success=True,
        )

    @staticmethod
    def admin_create_user(db: Session, req: RegisterRequest) -> TaiKhoanResponse:
        existing = (
            db.query(TaiKhoanModel)
            .filter(
                or_(
                    TaiKhoanModel.ten_dang_nhap == req.ten_dang_nhap,
                    TaiKhoanModel.email == req.email,
                )
            )
            .first()
        )
        if existing:
            if existing.ten_dang_nhap == req.ten_dang_nhap:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Tên đăng nhập đã tồn tại trong hệ thống.",
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email đã được đăng ký cho tài khoản khác.",
            )

        tai_khoan = TaiKhoanModel(
            ten_dang_nhap=req.ten_dang_nhap,
            email=req.email,
            sdt=req.sdt,
            mat_khau_hash=hash_password(req.mat_khau),
            vai_tro=req.vai_tro,
            trang_thai=TrangThaiTaiKhoanEnum.ACTIVE,
        )
        try:
            db.add(tai_khoan)
            db.flush()

            nguoi_dung = NguoiDungModel(
                id_tai_khoan=tai_khoan.id_tai_khoan,
                ho=req.ho,
                ten=req.ten,
            )
            db.add(nguoi_dung)
            db.commit()
            db.refresh(tai_khoan)
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Tên đăng nhập hoặc email đã tồn tại trong hệ thống.",
            )
        return UserService._to_response(tai_khoan)

    @staticmethod
    def delete_user_admin(db: Session, user_id: int, current_admin_id: int) -> UserActionResponse:
        user = (
            db.query(TaiKhoanModel)
            .filter(TaiKhoanModel.id_tai_khoan == user_id)
            .first()
        )
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Không tìm thấy người dùng có ID #{user_id}.",
            )

        if user.id_tai_khoan == current_admin_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Quản trị viên không thể tự xóa tài khoản của chính mình.",
            )

        if user.ten_dang_nhap.lower() == "admin" and user.vai_tro == VaiTroEnum.ADMIN:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Không thể xóa tài khoản Quản trị viên hệ thống (admin) mặc định.",
            )

        username = user.ten_dang_nhap
        db.delete(user)
        db.commit()

        return UserActionResponse(
            message=f"Đã xóa thành công tài khoản #{user_id} (@{username}) cùng hồ sơ liên quan.",
            id_tai_khoan=user_id,
            success=True,
        )

    @staticmethod
    def delete_user_self(db: Session, user_id: int) -> UserActionResponse:
        user = (
            db.query(TaiKhoanModel)
            .filter(TaiKhoanModel.id_tai_khoan == user_id)
            .first()
        )
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy tài khoản người dùng.",
            )

        if user.vai_tro == VaiTroEnum.ADMIN:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Tài khoản Quản trị viên không thể tự hủy tài khoản qua chức năng này.",
            )

        username = user.ten_dang_nhap
        db.delete(user)
        db.commit()

        return UserActionResponse(
            message=f"Tài khoản @{username} và toàn bộ thông tin cá nhân đã được xóa vĩnh viễn.",
            id_tai_khoan=user_id,
            success=True,
        )

    @staticmethod
    def seed_default_users(db: Session):
        """Khởi tạo tài khoản mẫu (Admin, Partner, Customer) nếu chưa có."""
        try:
            admin_acc = db.query(TaiKhoanModel).filter(
                or_(
                    TaiKhoanModel.ten_dang_nhap == "admin",
                    TaiKhoanModel.email == "admin@hotel.com",
                )
            ).first()

            if not admin_acc:
                admin_acc = TaiKhoanModel(
                    ten_dang_nhap="admin",
                    email="admin@hotel.com",
                    sdt="0901234567",
                    mat_khau_hash=hash_password("123456"),
                    vai_tro=VaiTroEnum.ADMIN,
                    trang_thai=TrangThaiTaiKhoanEnum.ACTIVE,
                )
                db.add(admin_acc)
                db.flush()
                profile_admin = NguoiDungModel(
                    id_tai_khoan=admin_acc.id_tai_khoan,
                    ho="Quản Trị",
                    ten="Viên Hệ Thống",
                    gioi_tinh="Nam",
                    dia_chi="Hà Nội, Việt Nam",
                )
                db.add(profile_admin)
                print(">>> Demo account initialized.")

            # Seed Partner mẫu
            partner_acc = db.query(TaiKhoanModel).filter(
                TaiKhoanModel.email == "partner@hotel.com"
            ).first()
            if not partner_acc:
                partner_acc = TaiKhoanModel(
                    ten_dang_nhap="partner1",
                    email="partner@hotel.com",
                    sdt="0912345678",
                    mat_khau_hash=hash_password("123456"),
                    vai_tro=VaiTroEnum.PARTNER,
                    trang_thai=TrangThaiTaiKhoanEnum.ACTIVE,
                )
                db.add(partner_acc)
                db.flush()
                profile_partner = NguoiDungModel(
                    id_tai_khoan=partner_acc.id_tai_khoan,
                    ho="Nguyen",
                    ten="Doi Tac",
                    gioi_tinh="Nam",
                    dia_chi="Da Nang, Viet Nam",
                )
                db.add(profile_partner)
                print(">>> Demo account initialized.")

            # Seed Customer mẫu
            cust_acc = db.query(TaiKhoanModel).filter(
                TaiKhoanModel.email == "customer@gmail.com"
            ).first()
            if not cust_acc:
                cust_acc = TaiKhoanModel(
                    ten_dang_nhap="customer1",
                    email="customer@gmail.com",
                    sdt="0987654321",
                    mat_khau_hash=hash_password("123456"),
                    vai_tro=VaiTroEnum.CUSTOMER,
                    trang_thai=TrangThaiTaiKhoanEnum.ACTIVE,
                )
                db.add(cust_acc)
                db.flush()
                profile_cust = NguoiDungModel(
                    id_tai_khoan=cust_acc.id_tai_khoan,
                    ho="Tran",
                    ten="Khach Hang",
                    gioi_tinh="Nữ",
                    dia_chi="TP. Ho Chi Minh, Viet Nam",
                )
                db.add(profile_cust)
                print(">>> Demo account initialized.")

            db.commit()
        except Exception as e:
            db.rollback()
            print("Warning seeding users:", str(e))
