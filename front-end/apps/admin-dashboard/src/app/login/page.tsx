"use client";

import { Building2 } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@repo/ui/button";
import { apiClient } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const res = await apiClient.login({
        ten_dang_nhap_hoac_email: email.trim(),
        mat_khau: password,
      });

      // Kiểm tra quyền hạn: Cho phép Admin và Partner (Chủ khách sạn) truy cập Dashboard
      if (res.user.vai_tro !== "ADMIN" && res.user.vai_tro !== "PARTNER") {
        setError(
          "Tài khoản này không có quyền truy cập trang Quản trị / Đối tác. Chỉ Quản trị viên (Admin) hoặc Đối tác khách sạn (Partner) mới được phép đăng nhập."
        );
        return;
      }

      // Lưu trữ JWT tokens và thông tin tài khoản
      localStorage.setItem("auth_token", res.access_token);
      localStorage.setItem("refresh_token", res.refresh_token);
      localStorage.setItem("auth_user", JSON.stringify(res.user));
      document.cookie = `auth_token=${res.access_token}; path=/; max-age=86400; SameSite=Lax`;

      // Chuyển hướng về trang chủ Admin Dashboard
      router.push("/");
    } catch (err: any) {
      const detail = err?.data?.detail;
      if (typeof detail === "string") {
        setError(detail);
      } else {
        setError("Email / Tên đăng nhập hoặc mật khẩu không chính xác.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  return <div className="admin-login-card">
    <div className="admin-login-brand"><Building2 size={28} strokeWidth={1.7} />LuxeStay</div>
    <div className="text-center mb-8"><h1 className="font-bold text-slate-800">Chào mừng trở lại</h1><p className="text-sm text-slate-500 mt-2">Đăng nhập bằng tài khoản Quản trị viên (Admin) hoặc Đối tác khách sạn (Partner).</p></div>
    {error && <div id="login-error" role="alert" className="admin-form-error">{error}</div>}
    <form onSubmit={handleSubmit} className="space-y-5">
      <div><label htmlFor="login-name" className="block text-sm font-medium text-slate-700 mb-2">Email hoặc tên đăng nhập</label>
        <input id="login-name" autoComplete="username" type="text" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="admin@hotel.com" aria-describedby={error ? "login-error" : undefined} className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
      </div>
      <div><label htmlFor="login-password" className="block text-sm font-medium text-slate-700 mb-2">Mật khẩu</label>
        <input id="login-password" autoComplete="current-password" type="password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="••••••••" aria-describedby={error ? "login-error" : undefined} className="w-full px-4 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
      </div>
      <Button type="submit" variant="primary" className="w-full" disabled={isLoading}>{isLoading ? "Đang xác thực..." : "Đăng Nhập"}</Button>
    </form>
  </div>;
}
