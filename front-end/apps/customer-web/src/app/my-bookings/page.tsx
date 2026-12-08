"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { apiClient } from "@/lib/api";
import { formatVND, formatDate, calculateNights, parseUtcDate } from "@/lib/utils";
import type { DatPhongItem, TrangThaiBooking } from "@repo/types";
import {
  Ticket,
  Calendar,
  Building2,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  ExternalLink,
  Search,
  Ban,
  X,
} from "lucide-react";

export default function MyBookingsPage() {
  const { isAuthenticated, isLoading: authLoading, openAuthModal } = useAuth();
  const [bookings, setBookings] = useState<DatPhongItem[]>([]);
  const [hotelNames, setHotelNames] = useState<Record<number, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [searchKeyword, setSearchKeyword] = useState("");

  // Cancel confirmation state
  const [cancelTarget, setCancelTarget] = useState<DatPhongItem | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(t);
  }, [feedback]);

  const fetchBookings = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const [bookingsRes, hotelsRes] = await Promise.allSettled([
        apiClient.getBookings({ page: 1, page_size: 50 }),
        apiClient.getHotels({ page: 1, page_size: 100 }),
      ]);

      if (bookingsRes.status === "fulfilled") {
        setBookings(Array.isArray(bookingsRes.value?.items) ? bookingsRes.value.items : []);
      } else {
        throw bookingsRes.reason;
      }

      if (hotelsRes.status === "fulfilled" && Array.isArray(hotelsRes.value?.items)) {
        const map: Record<number, string> = {};
        hotelsRes.value.items.forEach((h) => {
          map[h.id_khach_san] = h.ten_khach_san;
        });
        setHotelNames(map);
      }
    } catch (err: any) {
      console.error("Fetch my bookings error:", err);
      setErrorMessage(
        err?.message || "Không thể kết nối đến máy chủ. Vui lòng thử lại sau.",
      );
      setBookings([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (isAuthenticated) {
      fetchBookings();
    } else {
      setIsLoading(false);
    }
  }, [authLoading, isAuthenticated, fetchBookings]);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setIsCancelling(true);
    try {
      await apiClient.cancelBooking(cancelTarget.ma_booking);
      setFeedback({
        type: "success",
        text: `Đã hủy đơn ${cancelTarget.ma_booking} và nhả phòng thành công.`,
      });
      setCancelTarget(null);
      await fetchBookings();
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Không thể hủy đơn đặt phòng này.",
      });
    } finally {
      setIsCancelling(false);
    }
  };

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { all: bookings.length };
    bookings.forEach((b) => {
      counts[b.trang_thai] = (counts[b.trang_thai] || 0) + 1;
    });
    return counts;
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return bookings.filter((b) => {
      if (selectedStatus !== "all" && b.trang_thai !== selectedStatus) return false;
      if (!kw) return true;
      const hotelName = (hotelNames[b.id_khach_san] || "").toLowerCase();
      const roomName = (b.chi_tiet?.[0]?.ten_loai_phong || "").toLowerCase();
      const roomNum = (b.chi_tiet?.[0]?.so_phong || "").toLowerCase();
      return (
        b.ma_booking.toLowerCase().includes(kw) ||
        hotelName.includes(kw) ||
        roomName.includes(kw) ||
        roomNum.includes(kw)
      );
    });
  }, [bookings, selectedStatus, searchKeyword, hotelNames]);

  const getStatusBadge = (status: TrangThaiBooking) => {
    switch (status) {
      case "CONFIRMED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Đã xác nhận
          </span>
        );
      case "PENDING_PAYMENT":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock className="w-3.5 h-3.5" />
            Chờ thanh toán
          </span>
        );
      case "CANCELLED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle className="w-3.5 h-3.5" />
            Đã hủy
          </span>
        );
      case "COMPLETED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Hoàn thành
          </span>
        );
      case "REFUNDED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200">
            Đã hoàn tiền
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
            {status}
          </span>
        );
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
          <Ticket className="w-10 h-10" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Quản Lý Đơn Đặt Phòng Của Bạn
          </h1>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Vui lòng đăng nhập tài khoản để tra cứu lịch sử đặt phòng, tải vé điện tử QR hoặc hủy đơn giữ chỗ.
          </p>
        </div>
        <div>
          <button
            onClick={() => openAuthModal("login")}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-lg shadow-indigo-600/30 transition-all"
          >
            Đăng nhập ngay
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center gap-2 text-indigo-600 text-xs font-bold uppercase tracking-wider">
            <Ticket className="w-4 h-4" />
            Lịch sử đặt phòng
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
            Đơn Đặt Phòng Của Tôi
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Theo dõi tình trạng đơn, mở vé check-in QR hoặc chủ động hủy đơn khi thay đổi kế hoạch
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => fetchBookings()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Làm mới
          </button>
          <Link
            href="/search"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-md shadow-indigo-600/20 transition-all"
          >
            <Search className="w-3.5 h-3.5" />
            Đặt thêm phòng mới
          </Link>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 p-4 rounded-2xl border text-xs font-semibold ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Đóng">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Tabs + Search Input */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "all", label: "Tất cả" },
            { id: "CONFIRMED", label: "Đã xác nhận" },
            { id: "PENDING_PAYMENT", label: "Chờ thanh toán" },
            { id: "CANCELLED", label: "Đã hủy" },
            { id: "COMPLETED", label: "Hoàn thành" },
            { id: "REFUNDED", label: "Đã hoàn tiền" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedStatus(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                selectedStatus === tab.id
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
            >
              {tab.label} ({statusCounts[tab.id] || 0})
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            placeholder="Tìm theo mã đơn, khách sạn, phòng..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* Bookings List */}
      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-44 bg-white rounded-3xl border border-slate-200 animate-pulse"
            />
          ))}
        </div>
      ) : errorMessage ? (
        <div className="text-center py-16 bg-white rounded-3xl border border-rose-200 p-8 space-y-4 shadow-xs">
          <div className="w-16 h-16 rounded-full bg-rose-50 flex items-center justify-center mx-auto text-rose-500">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">
            Không thể tải danh sách đơn đặt phòng
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">{errorMessage}</p>
          <button
            onClick={() => fetchBookings()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-600/20 transition-all"
          >
            <RefreshCw className="w-4 h-4" />
            Thử lại
          </button>
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="text-center py-20 bg-white rounded-3xl border border-slate-200 p-8 space-y-4 shadow-xs">
          <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
            <Ticket className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">
            {selectedStatus === "all" && !searchKeyword
              ? "Bạn chưa có đơn đặt phòng nào"
              : "Không tìm thấy đơn đặt phòng phù hợp"}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Khám phá ngay các khách sạn đang mở đặt phòng tại LuxeStay.
          </p>
          <Link
            href="/search"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md transition-all"
          >
            <Search className="w-3.5 h-3.5" />
            Khám phá khách sạn ngay
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredBookings.map((bk) => {
            const nights = calculateNights(bk.ngay_nhan_phong, bk.ngay_tra_phong);
            const primaryRoom = bk.chi_tiet?.[0];
            const hotelName = hotelNames[bk.id_khach_san] || `Khách sạn #${bk.id_khach_san}`;
            const canCancel =
              bk.trang_thai === "PENDING_PAYMENT" || bk.trang_thai === "CONFIRMED";
            const holdDeadline = parseUtcDate(bk.han_giu_cho);
            const canResumePayment =
              bk.trang_thai === "PENDING_PAYMENT" &&
              (!holdDeadline || holdDeadline.getTime() > Date.now());

            return (
              <div
                key={bk.id_dat_phong}
                className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs hover:shadow-md transition-all space-y-4"
              >
                {/* Header Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Mã đơn:
                    </span>
                    <Link
                      href={`/booking/success/${bk.ma_booking}`}
                      className="font-mono text-base font-black text-indigo-700 hover:underline"
                    >
                      {bk.ma_booking}
                    </Link>
                    <span className="text-xs text-slate-400">
                      · Đặt ngày {formatDate(bk.ngay_tao)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">{getStatusBadge(bk.trang_thai)}</div>
                </div>

                {/* Details Grid */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                  <div className="md:col-span-8 space-y-3">
                    {/* Hotel & Room Title */}
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-800">
                        <Building2 className="w-4 h-4 text-indigo-600 shrink-0" />
                        <Link
                          href={`/hotels/${bk.id_khach_san}`}
                          className="hover:text-indigo-600 hover:underline"
                        >
                          {hotelName}
                        </Link>
                        {primaryRoom?.so_phong && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold">
                            Phòng {primaryRoom.so_phong}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-extrabold text-slate-900 mt-1">
                        {primaryRoom?.ten_loai_phong || "Hạng phòng tiêu chuẩn"}
                      </p>
                    </div>

                    {/* Stay Dates */}
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-indigo-600 shrink-0" />
                        <span>
                          Nhận: <strong>{formatDate(bk.ngay_nhan_phong)}</strong>
                        </span>
                      </div>
                      <span>→</span>
                      <div>
                        Trả: <strong>{formatDate(bk.ngay_tra_phong)}</strong>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[11px] font-bold">
                        {nights} đêm
                      </span>
                    </div>

                    {/* Hold deadline for PENDING_PAYMENT */}
                    {bk.trang_thai === "PENDING_PAYMENT" && holdDeadline && (
                      <p className="text-xs text-amber-700 font-semibold flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        Giữ chỗ đến:{" "}
                        {holdDeadline.toLocaleTimeString("vi-VN", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}{" "}
                        ({holdDeadline.toLocaleDateString("vi-VN")})
                      </p>
                    )}

                    {/* Guest Info */}
                    {bk.khach_o && (
                      <p className="text-xs text-slate-500">
                        Khách ở:{" "}
                        <strong className="text-slate-700">{bk.khach_o.ho_ten}</strong> (
                        {bk.khach_o.sdt})
                      </p>
                    )}
                  </div>

                  {/* Right Actions & Total Price */}
                  <div className="md:col-span-4 flex flex-col md:items-end justify-between gap-3 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100">
                    <div>
                      <p className="text-xs text-slate-400 md:text-right">Tổng thanh toán</p>
                      <p className="text-2xl font-black text-indigo-700 md:text-right">
                        {formatVND(bk.tong_tien)}
                      </p>
                      {bk.thue_phi ? (
                        <p className="text-[10px] text-slate-400 md:text-right">
                          (Gồm {formatVND(bk.thue_phi)} thuế VAT)
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full md:w-auto md:justify-end">
                      {canResumePayment && (
                        <Link
                          href={`/booking/checkout?resume_code=${encodeURIComponent(bk.ma_booking)}`}
                          className="flex-1 md:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition-colors"
                        >
                          Thanh toán ngay
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      )}

                      <Link
                        href={`/booking/success/${bk.ma_booking}`}
                        className="flex-1 md:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {bk.trang_thai === "CONFIRMED" || bk.trang_thai === "COMPLETED"
                          ? "Xem vé & QR"
                          : "Chi tiết đơn"}
                      </Link>

                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(bk)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-xs font-bold transition-colors"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Hủy đơn
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cancel Booking Confirmation Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          onClick={() => !isCancelling && setCancelTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Ban className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Xác nhận hủy đơn {cancelTarget.ma_booking}?
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Phòng đã giữ sẽ được giải phóng ngay lập tức và đơn chuyển sang trạng thái{" "}
                  <strong>Đã hủy</strong>. Bạn có chắc muốn tiếp tục?
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isCancelling}
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Giữ lại đơn
              </button>
              <button
                type="button"
                disabled={isCancelling}
                onClick={handleConfirmCancel}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {isCancelling ? "Đang hủy..." : "Xác nhận hủy đơn"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
