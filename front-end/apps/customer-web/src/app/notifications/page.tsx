"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { apiClient, notifyCustomerNotificationsChanged } from "@/lib/api";
import { parseUtcDate } from "@/lib/utils";
import type { ThongBaoItem } from "@repo/types";
import {
  Bell,
  Check,
  Trash2,
  RefreshCw,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Mail,
  ExternalLink,
} from "lucide-react";

const TYPE_LABELS: Record<string, string> = {
  BOOKING_CONFIRMED: "Xác nhận đặt phòng",
  PAYMENT_SUCCESS: "Thanh toán thành công",
  BOOKING_CANCELLED: "Hủy đặt phòng",
  OTP: "Mã xác thực OTP",
  SYSTEM: "Hệ thống",
};

export default function NotificationsPage() {
  const { isAuthenticated, isLoading: authLoading, openAuthModal } = useAuth();
  const [items, setItems] = useState<ThongBaoItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const fetchNotifications = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const res = await apiClient.getNotifications({
        notification_type: typeFilter === "all" ? undefined : typeFilter,
        page: 1,
        page_size: 50,
      });
      setItems(Array.isArray(res?.items) ? res.items : []);
    } catch (err: any) {
      setErrorMessage(
        err?.message || "Không thể tải danh sách thông báo từ Notification Service.",
      );
      setItems([]);
    } finally {
      setIsLoading(false);
    }
  }, [typeFilter]);

  useEffect(() => {
    if (authLoading) return;
    if (isAuthenticated) {
      fetchNotifications();
    } else {
      setIsLoading(false);
    }
  }, [authLoading, isAuthenticated, fetchNotifications]);

  const handleMarkRead = async (id: number) => {
    setBusyId(id);
    setActionError("");
    try {
      const updated = await apiClient.markNotificationAsRead(id);
      setItems((prev) => prev.map((n) => (n.id_thong_bao === id ? updated : n)));
      notifyCustomerNotificationsChanged();
    } catch (err: any) {
      setActionError(err?.message || "Không thể đánh dấu thông báo đã đọc.");
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    const unread = items.filter((n) => !n.is_read);
    if (unread.length === 0 || markingAll) return;
    setMarkingAll(true);
    setActionError("");
    try {
      const results = await Promise.allSettled(
        unread.map((n) => apiClient.markNotificationAsRead(n.id_thong_bao)),
      );
      const updatedMap = new Map<number, ThongBaoItem>();
      let failed = 0;
      results.forEach((r) => {
        if (r.status === "fulfilled") updatedMap.set(r.value.id_thong_bao, r.value);
        else failed += 1;
      });
      if (updatedMap.size > 0) {
        setItems((prev) => prev.map((n) => updatedMap.get(n.id_thong_bao) || n));
        notifyCustomerNotificationsChanged();
      }
      if (failed > 0) {
        setActionError(`Không thể cập nhật ${failed}/${unread.length} thông báo.`);
      }
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDelete = async (id: number) => {
    setBusyId(id);
    setActionError("");
    try {
      await apiClient.deleteNotification(id);
      setItems((prev) => prev.filter((n) => n.id_thong_bao !== id));
      notifyCustomerNotificationsChanged();
    } catch (err: any) {
      setActionError(err?.message || "Không thể xóa thông báo.");
    } finally {
      setBusyId(null);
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
          <Bell className="w-10 h-10" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">Hộp Thư Thông Báo</h1>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Đăng nhập để xem lịch sử thông báo xác nhận đặt phòng, thanh toán và hủy đơn từ Notification Service.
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

  const unreadCount = items.filter((i) => !i.is_read).length;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center gap-2 text-indigo-600 text-xs font-bold uppercase tracking-wider">
            <Bell className="w-4 h-4" />
            Notification Service
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
            Thông Báo Của Tôi
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {unreadCount > 0
              ? `Bạn có ${unreadCount} thông báo chưa đọc`
              : "Tất cả thông báo đã được đọc"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={markingAll}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-700 text-xs font-bold disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {markingAll ? "Đang cập nhật..." : "Đánh dấu tất cả đã đọc"}
            </button>
          )}
          <button
            type="button"
            onClick={() => fetchNotifications()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Làm mới
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Type Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: "all", label: "Tất cả" },
          { id: "BOOKING_CONFIRMED", label: "Xác nhận đặt phòng" },
          { id: "PAYMENT_SUCCESS", label: "Thanh toán" },
          { id: "BOOKING_CANCELLED", label: "Hủy đơn" },
          { id: "OTP", label: "OTP" },
          { id: "SYSTEM", label: "Hệ thống" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTypeFilter(tab.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
              typeFilter === tab.id
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : errorMessage ? (
        <div className="p-8 rounded-3xl bg-white border border-rose-200 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">{errorMessage}</p>
          <button
            type="button"
            onClick={() => fetchNotifications()}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
          >
            Thử lại
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="p-16 rounded-3xl bg-white border border-slate-200 text-center space-y-3">
          <Bell className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-900">Chưa có thông báo nào</h3>
          <p className="text-xs text-slate-500">
            Khi bạn đặt phòng, thanh toán hoặc hủy đơn, thông báo tự động từ RabbitMQ sẽ hiển thị tại đây.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const title =
              item.noi_dung?.tieu_de ||
              TYPE_LABELS[item.loai_thong_bao] ||
              item.loai_thong_bao;
            const body = item.noi_dung?.noi_dung_text || "";
            const isBusy = busyId === item.id_thong_bao;

            return (
              <div
                key={item.id_thong_bao}
                className={`rounded-2xl p-5 border transition-all flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                  item.is_read
                    ? "bg-white border-slate-200/80"
                    : "bg-indigo-50/40 border-indigo-200 shadow-xs"
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {!item.is_read && (
                      <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                    )}
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold">
                      {TYPE_LABELS[item.loai_thong_bao] || item.loai_thong_bao}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {(parseUtcDate(item.ngay_tao) || new Date(item.ngay_tao)).toLocaleString("vi-VN")}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      <Mail className="w-3 h-3" />
                      {item.kenh_gui}
                    </span>
                  </div>

                  <h3 className="text-sm font-extrabold text-slate-900">{title}</h3>
                  {body && (
                    <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                      {body}
                    </p>
                  )}

                  {item.ma_booking && (
                    <Link
                      href={`/booking/success/${item.ma_booking}`}
                      className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline pt-1"
                    >
                      Xem đơn {item.ma_booking}
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!item.is_read ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleMarkRead(item.id_thong_bao)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-600 hover:text-white text-xs font-bold transition-colors disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Đã đọc
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 px-2">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Đã đọc
                    </span>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDelete(item.id_thong_bao)}
                    aria-label="Xóa thông báo"
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
