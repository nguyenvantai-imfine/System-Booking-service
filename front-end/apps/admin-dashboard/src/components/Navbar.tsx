"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { Users, Building2, BedDouble, CalendarDays, CreditCard, Bell, LayoutDashboard, Menu, X, LogOut, ShieldCheck } from "lucide-react";
import { Dialog } from "./AdminUI";

const navigation = [
  { href: "/", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/Hotels", label: "Khách sạn", icon: Building2 },
  { href: "/Rooms", label: "Phòng & hạng phòng", icon: BedDouble },
  { href: "/Bookings", label: "Đặt phòng", icon: CalendarDays },
  { href: "/Payments", label: "Thanh toán", icon: CreditCard },
  { href: "/Users", label: "Người dùng", icon: Users },
  { href: "/Notifications", label: "Thông báo", icon: Bell },
];

function Brand({ onNavigate }: { onNavigate?: () => void }) {
  return <Link href="/" className="admin-brand" aria-label="LuxeStay — Tổng quan" onClick={onNavigate}>
    <span className="admin-brand-mark"><Building2 size={23} strokeWidth={1.7} /></span>
    <span><strong>LuxeStay</strong><small>KHÔNG GIAN QUẢN TRỊ</small></span>
  </Link>;
}

export default function Navbar({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  if (pathname === "/login") return <main id="admin-main" className="admin-login">{children}</main>;
  const current = navigation.find(item => item.href === pathname) ?? navigation[0];
  const logout = () => {
    for (const key of ["auth_token", "refresh_token", "auth_user"]) localStorage.removeItem(key);
    document.cookie = "auth_token=; path=/; max-age=0; SameSite=Lax";
    router.replace("/login");
  };
  const links = <nav aria-label="Điều hướng quản trị" className="admin-navigation">
    <p>QUẢN LÝ VẬN HÀNH</p>
    {navigation.map(item => {
      const Icon = item.icon;
      const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href + "/"));
      return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} onClick={() => setMobileOpen(false)}>
        <Icon size={19} strokeWidth={1.7} aria-hidden="true" /><span>{item.label}</span>
      </Link>;
    })}
  </nav>;
  const account = <div className="admin-sidebar-account">
    <div className="admin-account"><span className="admin-avatar">A</span><span><strong>Quản trị viên</strong><small>Quản lý hệ thống</small></span></div>
    <button type="button" onClick={logout}><LogOut size={17} aria-hidden="true" />Đăng xuất</button>
  </div>;
  return <>
    <div id="admin-shell" className="admin-shell">
      <a className="admin-skip" href="#admin-main">Chuyển đến nội dung</a>
      <aside className="admin-sidebar"><Brand />{links}{account}</aside>
      <div className="admin-workspace">
        <header className="admin-topbar">
          <div className="admin-topbar-location">
            <button ref={menuButton} type="button" className="admin-menu-button" aria-label="Mở điều hướng" aria-expanded={mobileOpen} aria-controls={mobileOpen ? "admin-mobile-navigation" : undefined} onClick={() => setMobileOpen(true)}><Menu size={22} /></button>
            <span className="admin-breadcrumb">Quản trị<span aria-hidden="true">/</span><strong>{current.label}</strong></span>
          </div>
          <span className="admin-role"><ShieldCheck size={16} aria-hidden="true" />Quản trị viên</span>
        </header>
        <main id="admin-main" tabIndex={-1}>{children}</main>
      </div>
    </div>
    {mobileOpen && <Dialog label="Điều hướng quản trị" onClose={() => { setMobileOpen(false); menuButton.current?.focus(); }} className="admin-drawer">
      <div id="admin-mobile-navigation" className="admin-drawer-content"><div className="admin-drawer-heading"><Brand onNavigate={() => setMobileOpen(false)} /><button type="button" aria-label="Đóng điều hướng" onClick={() => setMobileOpen(false)}><X size={22} /></button></div>{links}{account}</div>
    </Dialog>}
  </>;
}
