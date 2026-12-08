"use client";

import React, { useEffect, useCallback, useState, use } from "react";
import Link from "next/link";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { QRCode } from "@/components/QRCode";
import { formatVND, formatDate, calculateNights, parseUtcDate } from "@/lib/utils";
import type { KhachSanDetail } from "@repo/types";
import {
  CheckCircle2,
  Printer,
  Calendar,
  MapPin,
  Phone,
  Ticket,
  ShieldCheck,
  ArrowRight,
  Home,
  Clock,
  Sparkles,
  AlertCircle,
  RefreshCw,
} from "lucide-react";

export default function BookingSuccessPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const { isAuthenticated, isLoading: authLoading, openAuthModal } = useAuth();
  const [booking, setBooking] = useState<any>(null);
  const [hotelDetail, setHotelDetail] = useState<KhachSanDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const fetchBooking = useCallback(async () => {
    if (!code || !isAuthenticated) return;
    setIsLoading(true);
    setErrorMessage("");
    try {
      const data = await apiClient.getBookingDetail(code);
      setBooking(data);

      if (data?.id_khach_san) {
        try {
          const hotel = await apiClient.getHotelById(data.id_khach_san);
          setHotelDetail(hotel);
        } catch {
          setHotelDetail(null);
        }
      }
    } catch (err: any) {
      console.error("Could not fetch real booking detail:", err);
      setErrorMessage(
        err?.message ||
          "Không thể kết nối đến máy chủ để tải thông tin đơn đặt phòng. Vui lòng thử lại sau.",
      );
      setBooking(null);
    } finally {
      setIsLoading(false);
    }
  }, [code, isAuthenticated]);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setIsLoading(false);
      return;
    }
    fetchBooking();
  }, [authLoading, isAuthenticated, fetchBooking]);

  const handlePrintTicket = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  if (authLoading || isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center">
        <div className="inline-block w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-slate-500 font-medium">Đang tải thông tin vé điện tử...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="max-w-2xl mx-auto my-20 p-8 rounded-3xl bg-white border border-slate-200 text-center space-y-4 shadow-sm">
        <div className="w-16 h-16 rounded-full bg-indigo-50 flex items-center justify-center mx-auto text-indigo-600">
          <Ticket className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Vui lòng đăng nhập để xem vé điện tử</h2>
        <p className="text-sm text-slate-500">
          Thông tin đơn đặt phòng <strong>{code}</strong> được bảo vệ và chỉ hiển thị cho chủ tài khoản.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => openAuthModal("login")}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md transition-all"
          >
            Đăng nhập ngay
          </button>
          <Link
            href="/"
            className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
          >
            Về trang chủ
          </Link>
        </div>
      </div>
    );
  }

  if (errorMessage || !booking) {
    return (
      <div className="max-w-2xl mx-auto my-20 p-8 rounded-3xl bg-white border border-rose-200 text-center space-y-4 shadow-sm">
        <div className="w-16 h-16 rounded-full bg-rose-50 flex items-center justify-center mx-auto text-rose-500">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Không thể tải đơn đặt phòng</h2>
        <p className="text-sm text-slate-500">{errorMessage}</p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={() => fetchBooking()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md transition-all"
          >
            <RefreshCw className="w-4 h-4" />
            Thử lại
          </button>
          <Link
            href="/my-bookings"
            className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
          >
            Đơn đặt phòng của tôi
          </Link>
        </div>
      </div>
    );
  }

  const guest = booking?.khach_o || booking?.thong_tin_khach || {};
  const room = booking?.chi_tiet?.[0] || {};
  const hotelName =
    hotelDetail?.ten_khach_san ||
    booking?.khach_san?.ten_khach_san ||
    `Khách sạn #${booking.id_khach_san}`;
  const hotelAddress =
    [
      hotelDetail?.dia_chi || booking?.khach_san?.dia_chi,
      hotelDetail?.quan_huyen,
      hotelDetail?.thanh_pho,
    ]
      .filter(Boolean)
      .join(", ") || "Việt Nam";
  const nights = calculateNights(booking?.ngay_nhan_phong, booking?.ngay_tra_phong);

  const bookingStatus =
    typeof booking?.trang_thai === "string" ? booking.trang_thai : "UNKNOWN";
  const isBookingConfirmed =
    bookingStatus === "CONFIRMED" || bookingStatus === "COMPLETED";
  const holdDeadline = parseUtcDate(booking?.han_giu_cho);
  const canResumePayment =
    bookingStatus === "PENDING_PAYMENT" &&
    (!holdDeadline || holdDeadline.getTime() > Date.now());
  const bookingStatusLabel =
    bookingStatus === "CONFIRMED"
      ? "ĐÃ XÁC NHẬN"
      : bookingStatus === "PENDING_PAYMENT"
        ? "CHỜ THANH TOÁN"
        : bookingStatus === "CANCELLED"
          ? "ĐÃ HỦY"
          : bookingStatus === "COMPLETED"
            ? "HOÀN THÀNH"
            : bookingStatus === "REFUNDED"
              ? "ĐÃ HOÀN TIỀN"
              : bookingStatus;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Status Header */}
      <div className="text-center space-y-3">
        <div
          className={`w-16 h-16 rounded-3xl ${
            isBookingConfirmed
              ? "bg-emerald-100 text-emerald-600 shadow-emerald-500/20"
              : bookingStatus === "CANCELLED"
                ? "bg-rose-100 text-rose-600 shadow-rose-500/20"
                : "bg-amber-100 text-amber-700 shadow-amber-500/20"
          } flex items-center justify-center mx-auto shadow-lg`}
        >
          {isBookingConfirmed ? (
            <CheckCircle2 className="w-9 h-9" />
          ) : (
            <AlertCircle className="w-9 h-9" />
          )}
        </div>
        <div
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full ${
            isBookingConfirmed
              ? "bg-emerald-50 text-emerald-700"
              : bookingStatus === "CANCELLED"
                ? "bg-rose-50 text-rose-700"
                : "bg-amber-50 text-amber-800"
          } text-xs font-bold uppercase tracking-wider`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          {isBookingConfirmed
            ? "Đặt phòng thành công & Đã xác nhận"
            : bookingStatus === "PENDING_PAYMENT"
              ? "Đang giữ chỗ · Chờ xác nhận thanh toán"
              : `Trạng thái: ${bookingStatusLabel}`}
        </div>
        <h1 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight">
          {isBookingConfirmed
            ? "Cảm Ơn Quý Khách Đã Đặt Phòng!"
            : "Thông Tin Đơn Đặt Phòng"}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto">
          {bookingStatus === "COMPLETED" ? (
            <>Cảm ơn bạn đã hoàn tất kỳ lưu trú cùng LuxeStay!</>
          ) : isBookingConfirmed ? (
            <>
              Vé điện tử và mã QR check-in đã được gửi tự động tới email{" "}
              <strong className="text-slate-800">{guest.email || "của bạn"}</strong>.
            </>
          ) : bookingStatus === "PENDING_PAYMENT" ? (
            <>
              Đơn đặt phòng đang chờ thanh toán. Mã QR check-in sẽ kích hoạt ngay sau khi thanh toán thành công.
            </>
          ) : (
            <>
              Đơn đặt phòng hiện có trạng thái <strong>{bookingStatusLabel}</strong>.
            </>
          )}
        </p>
      </div>

      {/* ELECTRONIC TICKET (E-Ticket Card with QR) */}
      <div className="bg-white rounded-3xl border-2 border-indigo-100 shadow-2xl overflow-hidden print:border-none print:shadow-none">
        {/* Ticket Header */}
        <div className="bg-gradient-to-r from-indigo-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="text-[10px] uppercase font-bold tracking-widest text-indigo-300">
              {isBookingConfirmed
                ? "Vé Đặt Phòng Điện Tử (E-Ticket)"
                : "Phiếu Giữ Chỗ Đặt Phòng"}
            </span>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight">{hotelName}</h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
              <span className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                {hotelAddress}
              </span>
              {hotelDetail?.sdt_khach_san && (
                <span className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  {hotelDetail.sdt_khach_san}
                </span>
              )}
            </div>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">
              Mã đặt phòng (Booking Code)
            </span>
            <div className="text-lg sm:text-xl font-black font-mono tracking-wider bg-white/10 px-3.5 py-1.5 rounded-xl text-amber-300 mt-1 border border-white/10 inline-block">
              {booking?.ma_booking || code}
            </div>
          </div>
        </div>

        {/* Ticket Body */}
        <div className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
          {/* Left Details */}
          <div className="md:col-span-8 space-y-6">
            {/* Stay Dates Grid */}
            <div className="grid grid-cols-2 gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                  Ngày nhận phòng
                </span>
                <p className="text-base font-extrabold text-slate-900 mt-1">
                  {formatDate(booking?.ngay_nhan_phong)}
                </p>
                <p className="text-xs text-slate-500 font-medium">Từ 14:00</p>
              </div>

              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                  Ngày trả phòng ({nights} đêm)
                </span>
                <p className="text-base font-extrabold text-slate-900 mt-1">
                  {formatDate(booking?.ngay_tra_phong)}
                </p>
                <p className="text-xs text-slate-500 font-medium">Trước 12:00</p>
              </div>
            </div>

            {/* Room & Guest Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1">
                <span className="text-slate-400 font-medium">Hạng phòng & Số phòng:</span>
                <p className="text-sm font-bold text-slate-900">
                  {room.ten_loai_phong || "Chưa có thông tin"}
                </p>
                <p className="text-indigo-600 font-semibold">
                  Phòng: {room.so_phong || "Chưa có thông tin"}
                </p>
              </div>

              <div className="space-y-1">
                <span className="text-slate-400 font-medium">Khách lưu trú:</span>
                <p className="text-sm font-bold text-slate-900">
                  {guest.ho_ten || "Chưa có thông tin"}
                </p>
                <p className="text-slate-500">
                  {guest.sdt || "—"} {guest.email ? `· ${guest.email}` : ""}
                </p>
              </div>
            </div>

            {/* Price Breakdown & Status */}
            <div className="pt-4 border-t border-slate-100 space-y-2">
              {booking?.tien_phong != null && (
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Tiền phòng ({nights} đêm)</span>
                  <span className="font-semibold text-slate-800">
                    {formatVND(Number(booking.tien_phong))}
                  </span>
                </div>
              )}
              {booking?.thue_phi != null && (
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Thuế VAT (10%)</span>
                  <span className="font-semibold text-slate-800">
                    {formatVND(Number(booking.thue_phi))}
                  </span>
                </div>
              )}
              <div className="pt-2 flex items-center justify-between">
                <div>
                  <span className="text-xs text-slate-400 font-medium">Tổng tiền thanh toán</span>
                  <p className="text-2xl font-black text-indigo-700">
                    {booking?.tong_tien != null
                      ? formatVND(Number(booking.tong_tien))
                      : "Chưa có thông tin"}
                  </p>
                </div>

                <div className="text-right">
                  <span className="text-xs text-slate-400 font-medium">Trạng thái</span>
                  <div>
                    <span
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded-full ${
                        isBookingConfirmed
                          ? "bg-emerald-100 text-emerald-800"
                          : bookingStatus === "CANCELLED"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-800"
                      } text-xs font-extrabold mt-0.5`}
                    >
                      {bookingStatusLabel}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right QR Code Check-in Box */}
          <div className="md:col-span-4 flex flex-col items-center justify-center p-6 bg-slate-50/80 rounded-3xl border border-slate-200/80 text-center space-y-3">
            {isBookingConfirmed ? (
              <>
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-900">
                  Quét mã Check-in
                </span>
                <QRCode value={booking?.ma_booking || code} size={150} />
                <p className="text-[11px] text-slate-500 max-w-[180px] leading-relaxed">
                  Xuất trình mã QR này tại quầy lễ tân để nhận phòng nhanh chóng.
                </p>
              </>
            ) : (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-amber-800">
                  Mã check-in chỉ được cấp sau khi đơn đặt phòng được xác nhận.
                </p>
                {bookingStatus === "PENDING_PAYMENT" && (
                  <div className="flex flex-col gap-2">
                    {canResumePayment && (
                      <Link
                        href={`/booking/checkout?resume_code=${encodeURIComponent(booking?.ma_booking || code)}`}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors shadow-sm"
                      >
                        Tiếp tục thanh toán ngay
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => fetchBooking()}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Kiểm tra lại trạng thái
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Ticket Footer Instructions */}
        <div className="bg-slate-50 px-6 sm:px-8 py-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-500 gap-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              Thời gian check-in từ 14:00 · Check-out trước 12:00.
            </span>
          </div>
          <div className="flex items-center gap-1 font-semibold text-slate-700 shrink-0">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Xác thực bởi LuxeStay Cloud</span>
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2 print:hidden">
        <button
          onClick={handlePrintTicket}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-800 font-bold text-xs hover:bg-slate-50 transition-colors shadow-xs"
        >
          <Printer className="w-4 h-4 text-slate-600" />
          In vé điện tử / Lưu PDF
        </button>

        <Link
          href="/my-bookings"
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs transition-colors"
        >
          <Ticket className="w-4 h-4" />
          Đơn đặt phòng của tôi
        </Link>

        <Link
          href="/search"
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-600/20 transition-all"
        >
          <span>Khám phá thêm khách sạn</span>
          <ArrowRight className="w-4 h-4" />
        </Link>

        <Link
          href="/"
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
        >
          <Home className="w-4 h-4" />
          Về trang chủ
        </Link>
      </div>
    </div>
  );
}
