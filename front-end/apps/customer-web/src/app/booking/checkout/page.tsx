"use client";

import React, { useState, useEffect, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { formatVND, calculateNights } from "@/lib/utils";
import { OtpModal } from "@/components/OtpModal";
import { PhuongThucThanhToan } from "@repo/types";
import {
  ShieldCheck,
  CreditCard,
  Building2,
  Calendar,
  Users,
  CheckCircle2,
  AlertCircle,
  QrCode,
  Wallet,
  Landmark,
  ArrowRight,
  ChevronLeft,
  Clock,
} from "lucide-react";

function CheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isAuthenticated, openAuthModal } = useAuth();

  const hotelId = Number(searchParams.get("hotel_id"));
  const hotelName = searchParams.get("hotel_name") || "Khách sạn đã chọn";
  const roomTypeId = Number(searchParams.get("room_type_id"));
  const roomTypeName = searchParams.get("room_type_name") || "Hạng phòng đã chọn";
  const roomId = Number(searchParams.get("room_id"));
  const roomNumber = searchParams.get("room_number") || "—";
  const pricePerNight = Number(searchParams.get("price_per_night"));
  const checkIn = searchParams.get("check_in") || "";
  const checkOut = searchParams.get("check_out") || "";
  const isValidDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsedDate = new Date(`${value}T00:00:00.000Z`);
    return (
      Number.isFinite(parsedDate.getTime()) &&
      parsedDate.toISOString().slice(0, 10) === value
    );
  };
  const hasValidSelection =
    Number.isInteger(hotelId) &&
    hotelId > 0 &&
    Number.isInteger(roomTypeId) &&
    roomTypeId > 0 &&
    Number.isInteger(roomId) &&
    roomId > 0 &&
    Number.isFinite(pricePerNight) &&
    pricePerNight > 0 &&
    isValidDate(checkIn) &&
    isValidDate(checkOut) &&
    checkOut > checkIn;

  const nights = hasValidSelection ? calculateNights(checkIn, checkOut) : 0;
  const roomTotal = pricePerNight * nights;
  const taxAndFee = Math.round(roomTotal * 0.1); // 10% VAT & Service fee
  const finalTotal = roomTotal + taxAndFee;

  // Guest Information Form
  const [guestName, setGuestName] = useState(user?.ho_ten || "");
  const [guestEmail, setGuestEmail] = useState(user?.email || "");
  const [guestPhone, setGuestPhone] = useState(user?.sdt || "");
  const [specialNotes, setSpecialNotes] = useState("");

  // Payment Method
  const [paymentMethod, setPaymentMethod] = useState<PhuongThucThanhToan>(PhuongThucThanhToan.VNPAY);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // OTP Modal states
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [currentTxnCode, setCurrentTxnCode] = useState("");
  const [currentBookingCode, setCurrentBookingCode] = useState("");
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [isResendingOtp, setIsResendingOtp] = useState(false);
  const [otpError, setOtpError] = useState("");

  useEffect(() => {
    if (user) {
      setGuestName(previous => previous || user.ho_ten || "");
      setGuestEmail(previous => previous || user.email || "");
      setGuestPhone(previous => previous || user.sdt || "");
    }
  }, [user]);

  const clearOtpError = useCallback(() => setOtpError(""), []);

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    if (!hasValidSelection) {
      setErrorMessage("Thông tin phòng hoặc ngày lưu trú không hợp lệ. Vui lòng chọn lại phòng.");
      return;
    }

    if (!isAuthenticated) {
      setErrorMessage("Vui lòng đăng nhập tài khoản khách hàng trước khi xác nhận đặt phòng.");
      openAuthModal("login");
      return;
    }

    if (!guestName.trim() || !guestEmail.trim() || !guestPhone.trim()) {
      setErrorMessage("Vui lòng điền đầy đủ Họ tên, Email và Số điện thoại!");
      return;
    }

    setIsSubmitting(true);

    try {
      // 1. Tạo đơn đặt phòng qua Booking Service
      const bookingPayload = {
        id_khach_san: hotelId,
        ngay_nhan_phong: checkIn,
        ngay_tra_phong: checkOut,
        rooms: [
          {
            id_phong: roomId,
            id_loai_phong: roomTypeId,
            so_phong: roomNumber,
            ten_loai_phong: roomTypeName,
            gia: pricePerNight,
          },
        ],
        khach_o: {
          ho_ten: guestName.trim(),
          email: guestEmail.trim(),
          sdt: guestPhone.trim(),
          ghi_chu_dac_biet: specialNotes.trim() || undefined,
        },
        id_tai_khoan: user?.id ? Number(user.id) : undefined,
      };

      const bookingRes = await apiClient.createBookingOrder(bookingPayload);
      const bookingCode = bookingRes.ma_booking;
      const bookingId = bookingRes.id_dat_phong;

      // 2. Tạo giao dịch thanh toán kèm Idempotency-Key
      const idempotencyKey =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `checkout_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      const paymentRes = await apiClient.createPayment(
        {
          id_dat_phong: bookingId,
          ma_booking: bookingCode,
          so_tien: bookingRes.tong_tien,
          phuong_thuc: paymentMethod,
          ghi_chu: `Thanh toán cho đơn ${bookingCode}`,
        },
        idempotencyKey
      );

      const txnCode = paymentRes.ma_giao_dich_gateway;

      // 3. Sinh mã OTP và gửi qua RabbitMQ / Notification Service
      await apiClient.generatePaymentOtp({
        ma_giao_dich_gateway: txnCode,
        email: guestEmail.trim(),
      });

      // 4. Lưu trạng thái và mở Modal OTP
      setCurrentTxnCode(txnCode);
      setCurrentBookingCode(bookingCode);
      setOtpError("");
      setShowOtpModal(true);
    } catch (err: any) {
      console.error("Booking/Payment error:", err);
      setErrorMessage(
        err.message || "Không thể khởi tạo đơn đặt phòng hoặc thanh toán. Vui lòng kiểm tra lại thông tin."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyOtp = async (code: string) => {
    if (!currentTxnCode) return;
    setIsVerifyingOtp(true);
    setOtpError("");
    try {
      const payment = await apiClient.verifyPaymentOtp({
        ma_giao_dich_gateway: currentTxnCode,
        otp_code: code,
      });
      if (payment.trang_thai !== "SUCCESS") {
        throw new Error("Thanh toán chưa được đồng bộ với đơn đặt phòng. Vui lòng kiểm tra lịch sử đặt phòng hoặc liên hệ hỗ trợ trước khi thử lại.");
      }
      // Xác thực OTP thành công: chuyển sang trang thành công hiển thị vé & QR
      setShowOtpModal(false);
      router.push(`/booking/success/${currentBookingCode}`);
    } catch (err: any) {
      console.error("Verify OTP error:", err);
      setOtpError(err.message || "Mã OTP không chính xác hoặc đã hết hạn. Vui lòng thử lại.");
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    if (!currentTxnCode || !guestEmail) return;
    setIsResendingOtp(true);
    setOtpError("");
    try {
      await apiClient.generatePaymentOtp({
        ma_giao_dich_gateway: currentTxnCode,
        email: guestEmail.trim(),
      });
    } catch (err: any) {
      console.error("Resend OTP error:", err);
      setOtpError(err.message || "Không thể gửi lại mã OTP. Vui lòng thử lại sau.");
      throw err;
    } finally {
      setIsResendingOtp(false);
    }
  };

  if (!hasValidSelection) {
    return (
      <div className="max-w-2xl mx-auto my-20 p-8 rounded-3xl bg-white border border-amber-200 text-center space-y-4 shadow-sm">
        <div className="w-16 h-16 rounded-full bg-amber-50 flex items-center justify-center mx-auto text-amber-600">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Thiếu thông tin đặt phòng</h1>
        <p className="text-sm text-slate-500">
          Vui lòng chọn khách sạn, hạng phòng và ngày lưu trú hợp lệ trước khi thanh toán.
        </p>
        <Link
          href="/search"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs"
        >
          <ChevronLeft className="w-4 h-4" />
          Quay lại tìm phòng
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Back button */}
      <div>
        <Link
          href={`/hotels/${hotelId}`}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-indigo-600 transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
          Quay lại thông tin khách sạn
        </Link>
      </div>

      {/* Stepper Progress */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
        <div className="flex items-center justify-center gap-3 sm:gap-8 text-xs font-bold">
          <div className="flex items-center gap-2 text-indigo-600">
            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs">
              1
            </span>
            <span>Thông tin đặt phòng</span>
          </div>
          <span className="w-8 sm:w-16 h-0.5 bg-indigo-200" />
          <div className="flex items-center gap-2 text-indigo-600">
            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs">
              2
            </span>
            <span>Thanh toán</span>
          </div>
          <span className="w-8 sm:w-16 h-0.5 bg-slate-200" />
          <div className="flex items-center gap-2 text-slate-400">
            <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center text-xs">
              3
            </span>
            <span>Nhận vé điện tử & QR</span>
          </div>
        </div>
      </div>

      {!isAuthenticated && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-900">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <AlertCircle className="w-5 h-5 shrink-0 text-indigo-600" />
            <span>Bạn cần đăng nhập để giữ phòng 15 phút và nhận vé điện tử QR.</span>
          </div>
          <button
            type="button"
            onClick={() => openAuthModal("login")}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0 transition-colors"
          >
            Đăng nhập ngay
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="flex items-center gap-2.5 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-semibold">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Checkout Columns */}
      <form onSubmit={handleBookingSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* Left Column: Form & Payment Methods */}
        <div className="lg:col-span-7 space-y-8">
          {/* Guest Info Card */}
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900">
                Thông tin người nhận phòng
              </h3>
              <span className="text-xs font-bold text-indigo-600">
                * Bắt buộc
              </span>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                  Họ và tên khách chính *
                </label>
                <input
                  type="text"
                  required
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Ví dụ: NGUYEN VAN A (như trên CCCD)"
                  className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                    Email nhận vé điện tử *
                  </label>
                  <input
                    type="email"
                    required
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    placeholder="nguyenvana@gmail.com"
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Vé điện tử và mã QR sẽ gửi về địa chỉ này
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                    Số điện thoại liên hệ *
                  </label>
                  <input
                    type="tel"
                    required
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="0901234567"
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Khách sạn sẽ gọi để xác nhận dịch vụ
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                  Yêu cầu đặc biệt (Không bắt buộc)
                </label>
                <textarea
                  rows={2}
                  value={specialNotes}
                  onChange={(e) => setSpecialNotes(e.target.value)}
                  placeholder="Ví dụ: Nhận phòng muộn sau 18:00, phòng tầng cao, giường đôi..."
                  className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Payment Method Selector Card */}
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6">
            <div className="pb-4 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900">
                Phương thức thanh toán
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Mọi giao dịch đều được mã hóa và bảo mật an toàn tuyệt đối
              </p>
            </div>

            <div className="space-y-3">
              {/* VNPAY */}
              <label
                onClick={() => setPaymentMethod(PhuongThucThanhToan.VNPAY)}
                className={`flex items-center gap-4 p-4 rounded-2xl border cursor-pointer transition-all ${
                  paymentMethod === PhuongThucThanhToan.VNPAY
                    ? "border-indigo-600 bg-indigo-50/40 ring-1 ring-indigo-600"
                    : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === PhuongThucThanhToan.VNPAY}
                  onChange={() => setPaymentMethod(PhuongThucThanhToan.VNPAY)}
                  className="w-4 h-4 text-indigo-600"
                />
                <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center font-black text-xs shrink-0">
                  <QrCode className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold text-slate-900">VNPAY QR</p>
                  <p className="text-xs text-slate-500">
                    Quét mã QR bằng ứng dụng ngân hàng hoặc ví VNPAY
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-red-100 text-red-800 text-[10px] font-bold">
                  Khuyên dùng
                </span>
              </label>

              {/* MoMo */}
              <label
                onClick={() => setPaymentMethod(PhuongThucThanhToan.MOMO)}
                className={`flex items-center gap-4 p-4 rounded-2xl border cursor-pointer transition-all ${
                  paymentMethod === PhuongThucThanhToan.MOMO
                    ? "border-indigo-600 bg-indigo-50/40 ring-1 ring-indigo-600"
                    : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === PhuongThucThanhToan.MOMO}
                  onChange={() => setPaymentMethod(PhuongThucThanhToan.MOMO)}
                  className="w-4 h-4 text-indigo-600"
                />
                <div className="w-10 h-10 rounded-xl bg-pink-50 text-pink-600 flex items-center justify-center font-black text-xs shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold text-slate-900">Ví MoMo</p>
                  <p className="text-xs text-slate-500">
                    Thanh toán nhanh chóng qua ứng dụng ví MoMo
                  </p>
                </div>
              </label>

              {/* CREDIT_CARD */}
              <label
                onClick={() => setPaymentMethod(PhuongThucThanhToan.CREDIT_CARD)}
                className={`flex items-center gap-4 p-4 rounded-2xl border cursor-pointer transition-all ${
                  paymentMethod === PhuongThucThanhToan.CREDIT_CARD
                    ? "border-indigo-600 bg-indigo-50/40 ring-1 ring-indigo-600"
                    : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === PhuongThucThanhToan.CREDIT_CARD}
                  onChange={() => setPaymentMethod(PhuongThucThanhToan.CREDIT_CARD)}
                  className="w-4 h-4 text-indigo-600"
                />
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-black text-xs shrink-0">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold text-slate-900">
                    Thẻ tín dụng quốc tế (CREDIT_CARD)
                  </p>
                  <p className="text-xs text-slate-500">
                    Hỗ trợ thanh toán bảo mật bằng thẻ Visa, MasterCard, JCB
                  </p>
                </div>
              </label>

              {/* CASH */}
              <label
                onClick={() => setPaymentMethod(PhuongThucThanhToan.CASH)}
                className={`flex items-center gap-4 p-4 rounded-2xl border cursor-pointer transition-all ${
                  paymentMethod === PhuongThucThanhToan.CASH
                    ? "border-indigo-600 bg-indigo-50/40 ring-1 ring-indigo-600"
                    : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === PhuongThucThanhToan.CASH}
                  onChange={() => setPaymentMethod(PhuongThucThanhToan.CASH)}
                  className="w-4 h-4 text-indigo-600"
                />
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-black text-xs shrink-0">
                  <Landmark className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold text-slate-900">
                    Tiền mặt tại khách sạn (CASH)
                  </p>
                  <p className="text-xs text-slate-500">
                    Giữ phòng trước, thanh toán trực tiếp tại quầy lễ tân
                  </p>
                </div>
              </label>
            </div>
          </div>
        </div>

        {/* Right Column: Order Summary & Submit */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6 sticky top-28">
            <h3 className="text-lg font-bold text-slate-900 pb-3 border-b border-slate-100">
              Tóm tắt đơn đặt phòng
            </h3>

            {/* Hotel & Room Info */}
            <div className="space-y-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                  Khách sạn
                </span>
                <h4 className="text-base font-extrabold text-slate-900">
                  {hotelName}
                </h4>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5">
                <p className="text-xs font-bold text-slate-800">
                  {roomTypeName}
                </p>
                <p className="text-xs text-slate-500">
                  Số phòng dự kiến: <strong className="text-slate-800">{roomNumber}</strong>
                </p>
              </div>
            </div>

            {/* Stay Dates */}
            <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-100 text-xs">
              <div>
                <span className="text-slate-400 font-medium">Nhận phòng:</span>
                <p className="font-bold text-slate-900 mt-0.5">{checkIn}</p>
                <p className="text-[11px] text-slate-500">Từ 14:00</p>
              </div>
              <div>
                <span className="text-slate-400 font-medium">Trả phòng:</span>
                <p className="font-bold text-slate-900 mt-0.5">{checkOut}</p>
                <p className="text-[11px] text-slate-500">Trước 12:00</p>
              </div>
            </div>

            {/* Price Breakdown */}
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>
                  Tiền phòng ({nights} đêm x {formatVND(pricePerNight)})
                </span>
                <span className="font-bold text-slate-900">
                  {formatVND(roomTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Thuế VAT (10%)</span>
                <span className="font-bold text-slate-900">
                  {formatVND(taxAndFee)}
                </span>
              </div>
              <div className="flex items-center justify-between text-emerald-600 font-semibold">
                <span>Ưu đãi thành viên LuxeStay</span>
                <span>Miễn phí bữa sáng</span>
              </div>
            </div>

            {/* Final Total */}
            <div className="pt-4 border-t border-slate-200 flex items-baseline justify-between">
              <div>
                <p className="text-xs text-slate-500 font-medium">Tổng thanh toán cuối cùng</p>
                <p className="text-[10px] text-slate-400">Đã bao gồm thuế VAT (10%) và phí</p>
              </div>
              <span className="text-2xl font-black text-indigo-700">
                {formatVND(finalTotal)}
              </span>
            </div>

            {/* Pending OTP Re-open Banner if closed */}
            {currentBookingCode && !showOtpModal && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-800">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Đơn {currentBookingCode} đang chờ xác thực OTP</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOtpModal(true)}
                  className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition-colors"
                >
                  Mở lại màn hình nhập mã OTP
                </button>
                <Link
                  href={`/booking/success/${currentBookingCode}`}
                  className="block text-center text-xs font-bold text-amber-800 hover:underline pt-1"
                >
                  Xem trạng thái đơn {currentBookingCode} →
                </Link>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-base shadow-xl shadow-indigo-600/30 hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <span className="inline-block w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Đang khởi tạo giao dịch & gửi mã OTP...</span>
                </>
              ) : (
                <>
                  <span>Xác nhận và Thanh toán</span>
                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>

            <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400 text-center">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Bảo mật giao dịch bằng SSL 256-bit</span>
            </div>
          </div>
        </div>
      </form>

      {/* OTP Verification Modal */}
      <OtpModal
        isOpen={showOtpModal}
        onClose={() => setShowOtpModal(false)}
        email={guestEmail.trim()}
        txnCode={currentTxnCode}
        bookingCode={currentBookingCode}
        onVerify={handleVerifyOtp}
        onResend={handleResendOtp}
        isVerifying={isVerifyingOtp}
        isResending={isResendingOtp}
        errorMessage={otpError}
        clearError={clearOtpError}
      />
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto px-4 py-16 text-center text-slate-400">
          Đang tải thông tin thanh toán...
        </div>
      }
    >
      <CheckoutContent />
    </Suspense>
  );
}
