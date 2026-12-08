"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Users,
  Building2,
  BedDouble,
  CalendarDays,
  CreditCard,
  Bell,
  LayoutDashboard,
  Menu,
  X,
  LogOut,
  ShieldCheck,
  Store,
  Lock,
} from "lucide-react";
import type { TaiKhoanResponse } from "@repo/types";
import { apiClient, getStoredAuthUser } from "@/lib/api";
import { Dialog } from "./AdminUI";

const ADMIN_NAVIGATION = [
  { href: "/", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/Hotels", label: "Khách sạn", icon: Building2 },
  { href: "/Rooms", label: "Phòng & hạng phòng", icon: BedDouble },
  { href: "/Bookings", label: "Đặt phòng", icon: CalendarDays },
  { href: "/Payments", label: "Thanh toán", icon: CreditCard },
  { href: "/Users", label: "Người dùng", icon: Users },
  { href: "/Notifications", label: "Thông báo", icon: Bell },
];

const PARTNER_NAVIGATION = [
  { href: "/", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/Hotels", label: "Khách sạn của tôi", icon: Building2 },
  { href: "/Rooms", label: "Phòng & hạng phòng", icon: BedDouble },
  { href: "/Notifications", label: "Thông báo", icon: Bell },
];

const ADMIN_ONLY_PATHS = ["/Bookings", "/Payments", "/Users"];

function Brand({
  isPartner,
  onNavigate,
}: {
  isPartner: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href="/"
      className="admin-brand"
      aria-label="LuxeStay — Tổng quan"
      onClick={onNavigate}
    >
      <span className="admin-brand-mark">
        <Building2 size={23} strokeWidth={1.7} />
      </span>
      <span>
        <strong>LuxeStay</strong>
        <small>{isPartner ? "CỔNG ĐỐI TÁC KHÁCH SẠN" : "KHÔNG GIAN QUẢN TRỊ"}</small>
      </span>
    </Link>
  );
}

export default function Navbar({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authUser, setAuthUser] = useState<TaiKhoanResponse | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (pathname === "/login") {
      setAuthReady(true);
      setUnreadCount(0);
      return;
    }
    const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null;
    const u = getStoredAuthUser();
    if (!token || !u) {
      setAuthUser(null);
      setAuthReady(false);
      setUnreadCount(0);
      router.replace("/login");
      return;
    }
    setAuthUser(u);
    setAuthReady(true);

    let cancelled = false;
    const refreshUnread = () => {
      apiClient
        .getNotifications({ page: 1, page_size: 30 })
        .then((res) => {
          if (!cancelled) {
            setUnreadCount((res.items || []).filter((n) => !n.is_read).length);
          }
        })
        .catch(() => {
          if (!cancelled) setUnreadCount(0);
        });
    };

    refreshUnread();
    window.addEventListener("admin:notifications-changed", refreshUnread);
    return () => {
      cancelled = true;
      window.removeEventListener("admin:notifications-changed", refreshUnread);
    };
  }, [pathname, router]);

  if (pathname === "/login") {
    return (
      <main id="admin-main" className="admin-login">
        {children}
      </main>
    );
  }

  if (!authReady || !authUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  const isPartner = authUser?.vai_tro === "PARTNER";
  const navigation = isPartner ? PARTNER_NAVIGATION : ADMIN_NAVIGATION;
  const current =
    navigation.find(
      (item) =>
        pathname === item.href ||
        (item.href !== "/" && pathname.startsWith(item.href + "/")),
    ) ?? navigation[0];

  const isForbiddenForPartner =
    isPartner &&
    ADMIN_ONLY_PATHS.some(
      (prefix) => pathname === prefix || pathname.startsWith(prefix + "/"),
    );

  const displayName =
    authUser?.ho_va_ten ||
    authUser?.profile?.ho_va_ten ||
    authUser?.nguoi_dung?.ho_va_ten ||
    authUser?.ten_dang_nhap ||
    (isPartner ? "Đối tác" : "Quản trị viên");
  const avatarChar = (displayName.charAt(0) || (isPartner ? "P" : "A")).toUpperCase();

  const logout = () => {
    for (const key of ["auth_token", "refresh_token", "auth_user"]) {
      localStorage.removeItem(key);
    }
    document.cookie = "auth_token=; path=/; max-age=0; SameSite=Lax";
    setAuthUser(null);
    router.replace("/login");
  };

  const links = (
    <nav aria-label="Điều hướng quản trị" className="admin-navigation">
      <p>{isPartner ? "QUẢN LÝ ĐỐI TÁC" : "QUẢN LÝ VẬN HÀNH"}</p>
      {navigation.map((item) => {
        const Icon = item.icon;
        const active =
          pathname === item.href ||
          (item.href !== "/" && pathname.startsWith(item.href + "/"));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            onClick={() => setMobileOpen(false)}
          >
            <Icon size={19} strokeWidth={1.7} aria-hidden="true" />
            <span className="flex-1">{item.label}</span>
            {item.href === "/Notifications" && unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[11px] font-bold leading-none">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  const account = (
    <div className="admin-sidebar-account">
      <div className="admin-account">
        <span className="admin-avatar">{avatarChar}</span>
        <span className="min-w-0">
          <strong className="truncate">{displayName}</strong>
          <small>{isPartner ? "Đối tác khách sạn" : "Quản lý hệ thống"}</small>
        </span>
      </div>
      <button type="button" onClick={logout}>
        <LogOut size={17} aria-hidden="true" />
        Đăng xuất
      </button>
    </div>
  );

  return (
    <>
      <div id="admin-shell" className="admin-shell">
        <a className="admin-skip" href="#admin-main">
          Chuyển đến nội dung
        </a>
        <aside className="admin-sidebar">
          <Brand isPartner={isPartner} />
          {links}
          {account}
        </aside>
        <div className="admin-workspace">
          <header className="admin-topbar">
            <div className="admin-topbar-location">
              <button
                ref={menuButton}
                type="button"
                className="admin-menu-button"
                aria-label="Mở điều hướng"
                aria-expanded={mobileOpen}
                aria-controls={mobileOpen ? "admin-mobile-navigation" : undefined}
                onClick={() => setMobileOpen(true)}
              >
                <Menu size={22} />
              </button>
              <span className="admin-breadcrumb">
                {isPartner ? "Đối tác" : "Quản trị"}
                <span aria-hidden="true">/</span>
                <strong>{current.label}</strong>
              </span>
            </div>
            <span className="admin-role">
              {isPartner ? (
                <>
                  <Store size={16} aria-hidden="true" />
                  Đối tác khách sạn
                </>
              ) : (
                <>
                  <ShieldCheck size={16} aria-hidden="true" />
                  Quản trị viên
                </>
              )}
            </span>
          </header>
          <main id="admin-main" tabIndex={-1}>
            {isForbiddenForPartner ? (
              <div className="admin-page">
                <section className="admin-summary max-w-xl mx-auto text-center space-y-4 py-10">
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                    <Lock size={22} />
                  </div>
                  <h2>Khu vực dành riêng cho Quản trị viên</h2>
                  <p>
                    Tài khoản Đối tác (<strong>{authUser?.ten_dang_nhap}</strong>) chỉ quản lý khách sạn, phòng và thông báo thuộc quyền sở hữu của mình.
                  </p>
                  <div className="pt-2">
                    <Link
                      href="/"
                      className="inline-flex items-center px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
                    >
                      Quay về Tổng quan Đối tác
                    </Link>
                  </div>
                </section>
              </div>
            ) : (
              children
            )}
          </main>
        </div>
      </div>
      {mobileOpen && (
        <Dialog
          label="Điều hướng quản trị"
          onClose={() => {
            setMobileOpen(false);
            menuButton.current?.focus();
          }}
          className="admin-drawer"
        >
          <div id="admin-mobile-navigation" className="admin-drawer-content">
            <div className="admin-drawer-heading">
              <Brand isPartner={isPartner} onNavigate={() => setMobileOpen(false)} />
              <button
                type="button"
                aria-label="Đóng điều hướng"
                onClick={() => setMobileOpen(false)}
              >
                <X size={22} />
              </button>
            </div>
            {links}
            {account}
          </div>
        </Dialog>
      )}
    </>
  );
}
