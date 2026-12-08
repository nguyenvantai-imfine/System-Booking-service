"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { apiClient } from "@/lib/api";
import type { TaiKhoanResponse } from "@repo/types";
import {
  User,
  Mail,
  Phone,
  MapPin,
  CreditCard,
  Calendar,
  Save,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";

export default function ProfilePage() {
  const { isAuthenticated, isLoading: authLoading, openAuthModal, refreshUser } = useAuth();
  const [account, setAccount] = useState<TaiKhoanResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );

  const [form, setForm] = useState({
    ho: "",
    ten: "",
    sdt: "",
    ngay_sinh: "",
    gioi_tinh: "",
    dia_chi: "",
    cccd: "",
  });

  const loadProfile = useCallback(async () => {
    setIsLoading(true);
    setFeedback(null);
    try {
      const me = await apiClient.getMe();
      setAccount(me);
      const p = me.profile || me.nguoi_dung;
      const rawGender = (p?.gioi_tinh || "").trim();
      const normalizedGender = rawGender.toLowerCase() === "nu" ? "Nữ" : rawGender;
      setForm({
        ho: p?.ho || "",
        ten: p?.ten || "",
        sdt: me.sdt || "",
        ngay_sinh: p?.ngay_sinh ? String(p.ngay_sinh).slice(0, 10) : "",
        gioi_tinh: normalizedGender,
        dia_chi: p?.dia_chi || "",
        cccd: p?.cccd || "",
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Không thể tải hồ sơ cá nhân từ User Service.",
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (isAuthenticated) {
      loadProfile();
    } else {
      setIsLoading(false);
    }
  }, [authLoading, isAuthenticated, loadProfile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setFeedback(null);
    try {
      const updated = await apiClient.updateProfile({
        ho: form.ho.trim() || null,
        ten: form.ten.trim() || null,
        sdt: form.sdt.trim() || null,
        ngay_sinh: form.ngay_sinh || null,
        gioi_tinh: form.gioi_tinh || null,
        dia_chi: form.dia_chi.trim() || null,
        cccd: form.cccd.trim() || null,
      });
      setAccount(updated);
      await refreshUser();
      setFeedback({
        type: "success",
        text: "Đã cập nhật hồ sơ cá nhân thành công!",
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Cập nhật hồ sơ thất bại. Vui lòng kiểm tra lại thông tin.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (authLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center">
        <div className="inline-block w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-6">
        <div className="w-20 h-20 rounded-3xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto shadow-sm">
          <User className="w-10 h-10" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">Hồ Sơ Cá Nhân</h1>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Vui lòng đăng nhập để xem và cập nhật thông tin liên hệ, số điện thoại và giấy tờ nhận phòng.
          </p>
        </div>
        <button
          onClick={() => openAuthModal("login")}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-lg"
        >
          Đăng nhập ngay
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="pb-5 border-b border-slate-200">
        <div className="inline-flex items-center gap-2 text-indigo-600 text-xs font-bold uppercase tracking-wider">
          <User className="w-4 h-4" />
          Tài khoản thành viên
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
          Hồ Sơ Cá Nhân
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Thông tin hồ sơ được đồng bộ trực tiếp với User Service và tự điền sẵn khi bạn đặt phòng
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2.5 p-4 rounded-2xl border text-xs font-semibold ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {isLoading ? (
        <div className="h-80 rounded-3xl bg-white border border-slate-200 animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Account Summary Card */}
          <div className="md:col-span-4 space-y-4">
            <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-indigo-600 text-white text-2xl font-black flex items-center justify-center mx-auto shadow-md shadow-indigo-600/20 uppercase">
                {(form.ten || account?.ten_dang_nhap || "U").charAt(0)}
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  {[form.ho, form.ten].filter(Boolean).join(" ") || account?.ten_dang_nhap}
                </h2>
                <p className="text-xs text-slate-500 font-mono">@{account?.ten_dang_nhap}</p>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                {account?.vai_tro} · {account?.trang_thai}
              </div>
              <div className="pt-3 border-t border-slate-100 text-left space-y-2 text-xs text-slate-600">
                <p className="flex items-center gap-2 truncate">
                  <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="truncate">{account?.email}</span>
                </p>
                {account?.ngay_tao && (
                  <p className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>
                      Tham gia:{" "}
                      {new Date(account.ngay_tao).toLocaleDateString("vi-VN")}
                    </span>
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Editable Profile Form */}
          <form
            onSubmit={handleSubmit}
            className="md:col-span-8 bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-5"
          >
            <h2 className="text-base font-extrabold text-slate-900 pb-3 border-b border-slate-100">
              Cập nhật thông tin cá nhân
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Họ</label>
                <input
                  type="text"
                  value={form.ho}
                  onChange={(e) => setForm({ ...form, ho: e.target.value })}
                  placeholder="Nguyễn"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Tên</label>
                <input
                  type="text"
                  value={form.ten}
                  onChange={(e) => setForm({ ...form, ten: e.target.value })}
                  placeholder="Văn A"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  Số điện thoại
                </label>
                <input
                  type="tel"
                  value={form.sdt}
                  onChange={(e) => setForm({ ...form, sdt: e.target.value })}
                  placeholder="0901234567"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-slate-400" />
                  CCCD / Hộ chiếu
                </label>
                <input
                  type="text"
                  value={form.cccd}
                  onChange={(e) => setForm({ ...form, cccd: e.target.value })}
                  placeholder="079200012345"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Ngày sinh</label>
                <input
                  type="date"
                  value={form.ngay_sinh}
                  onChange={(e) => setForm({ ...form, ngay_sinh: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Giới tính</label>
                <select
                  value={form.gioi_tinh}
                  onChange={(e) => setForm({ ...form, gioi_tinh: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">Chưa chọn</option>
                  <option value="Nam">Nam</option>
                  <option value="Nữ">Nữ</option>
                  <option value="Khác">Khác</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                Địa chỉ liên hệ
              </label>
              <input
                type="text"
                value={form.dia_chi}
                onChange={(e) => setForm({ ...form, dia_chi: e.target.value })}
                placeholder="Số nhà, đường, quận/huyện, tỉnh/thành phố"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-md shadow-indigo-600/20 disabled:opacity-60 transition-all"
              >
                <Save className="w-4 h-4" />
                {isSaving ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
