"use client";

import React, { useEffect, useCallback, useState, use, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiClient } from "@/lib/api";
import { addDaysDateString, formatVND, getTodayDateString, calculateNights } from "@/lib/utils";
import {
  extractHotelImages,
  FALLBACK_HOTEL_IMAGES,
  getFavoriteHotelIds,
  toggleFavoriteHotelId,
} from "@/lib/hotel-enrichment";
import type { KhachSanDetail, LoaiPhongDetail, PhongItem } from "@repo/types";
import {
  MapPin,
  Maximize2,
  Users,
  CheckCircle2,
  Calendar,
  ChevronRight,
  ChevronLeft,
  Share2,
  Heart,
  AlertCircle,
  RefreshCw,
  Phone,
  Mail,
  Sparkles,
  DoorOpen,
  X,
  Images,
  ShieldCheck,
} from "lucide-react";

function HotelDetailContent({ hotelId }: { hotelId: number }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const checkIn = String(searchParams.get("check_in") || getTodayDateString(0));
  const rawCheckOut = String(searchParams.get("check_out") || "");
  const checkOut =
    rawCheckOut && rawCheckOut > checkIn ? rawCheckOut : addDaysDateString(checkIn, 1);
  const adultsParam = Math.max(1, parseInt(searchParams.get("adults") || "2", 10) || 2);
  const childrenParam = Math.max(0, parseInt(searchParams.get("children") || "0", 10) || 0);
  const numGuests = adultsParam + childrenParam;
  const nights = calculateNights(checkIn, checkOut);

  const [hotel, setHotel] = useState<KhachSanDetail | null>(null);
  const [roomTypes, setRoomTypes] = useState<LoaiPhongDetail[]>([]);
  const [availableRooms, setAvailableRooms] = useState<PhongItem[]>([]);
  const [selectedRoomByType, setSelectedRoomByType] = useState<Record<number, number>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [bookingWarning, setBookingWarning] = useState("");
  const [roomTypeError, setRoomTypeError] = useState("");
  const [availabilityError, setAvailabilityError] = useState("");

  // Date & guest editor
  const [isEditingDates, setIsEditingDates] = useState(false);
  const [draftCheckIn, setDraftCheckIn] = useState(checkIn);
  const [draftCheckOut, setDraftCheckOut] = useState(checkOut);
  const [draftGuests, setDraftGuests] = useState(numGuests);
  const [dateError, setDateError] = useState("");

  // Interactive UI states (favorites, toast, lightbox)
  const [isFavorite, setIsFavorite] = useState(false);
  const [inlineToast, setInlineToast] = useState("");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    setIsFavorite(getFavoriteHotelIds().includes(hotelId));
  }, [hotelId]);

  useEffect(() => {
    if (!inlineToast) return;
    const t = setTimeout(() => setInlineToast(""), 2800);
    return () => clearTimeout(t);
  }, [inlineToast]);

  useEffect(() => {
    setDraftCheckIn(checkIn);
    setDraftCheckOut(checkOut);
    setDraftGuests(numGuests);
  }, [checkIn, checkOut, numGuests]);

  const handleApplyDates = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftCheckIn || !draftCheckOut || draftCheckIn >= draftCheckOut) {
      setDateError("Ngày trả phòng phải sau ngày nhận phòng.");
      return;
    }
    setDateError("");
    setIsEditingDates(false);
    const next = new URLSearchParams(searchParams.toString());
    next.set("check_in", draftCheckIn);
    next.set("check_out", draftCheckOut);
    next.set("adults", String(Math.max(1, draftGuests)));
    next.delete("children");
    router.replace(`/hotels/${hotelId}?${next.toString()}`, { scroll: false });
  };

  const fetchHotelDetail = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    setRoomTypeError("");
    setAvailabilityError("");
    try {
      const hotelData = await apiClient.getHotelById(hotelId);
      setHotel(hotelData);

      const [typesRes, roomsRes] = await Promise.allSettled([
        apiClient.getRoomTypesByHotel(hotelId),
        apiClient.getAvailableRooms({
          hotel_id: hotelId,
          check_in: checkIn,
          check_out: checkOut,
          num_guests: numGuests,
        }),
      ]);

      if (typesRes.status === "fulfilled") {
        setRoomTypes(Array.isArray(typesRes.value) ? typesRes.value : []);
      } else {
        setRoomTypes([]);
        setRoomTypeError("Không thể tải danh sách hạng phòng. Vui lòng thử lại.");
      }

      if (roomsRes.status === "fulfilled") {
        const rooms = Array.isArray(roomsRes.value) ? roomsRes.value : [];
        setAvailableRooms(rooms);
        const defaults: Record<number, number> = {};
        rooms.forEach((room) => {
          if (defaults[room.id_loai_phong] === undefined) {
            defaults[room.id_loai_phong] = room.id_phong;
          }
        });
        setSelectedRoomByType(defaults);
      } else {
        setAvailableRooms([]);
        setAvailabilityError(
          "Không thể xác minh tình trạng phòng theo ngày đã chọn. Vui lòng thử lại trước khi đặt.",
        );
      }
    } catch (err: any) {
      console.error("Error loading hotel details:", err);
      setErrorMessage("Không thể kết nối đến máy chủ. Vui lòng thử lại sau.");
    } finally {
      setIsLoading(false);
    }
  }, [hotelId, checkIn, checkOut, numGuests]);

  useEffect(() => {
    fetchHotelDetail();
  }, [fetchHotelDetail]);

  const realImages = extractHotelImages(hotel, hotelId);
  // Build up to 5 gallery images: prioritize real images from Hotel Service, pad only for grid balance
  const galleryImages = [...realImages];
  let padIdx = 0;
  while (galleryImages.length < 3 && padIdx < FALLBACK_HOTEL_IMAGES.length) {
    const candidate = FALLBACK_HOTEL_IMAGES[(hotelId + padIdx) % FALLBACK_HOTEL_IMAGES.length];
    if (!galleryImages.includes(candidate)) {
      galleryImages.push(candidate);
    }
    padIdx += 1;
  }

  // Lightbox keyboard navigation
  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxIndex(null);
      if (e.key === "ArrowRight") {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % galleryImages.length,
        );
      }
      if (e.key === "ArrowLeft") {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + galleryImages.length) % galleryImages.length,
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxIndex, galleryImages.length]);

  const handleBookNow = (roomType: LoaiPhongDetail) => {
    setBookingWarning("");
    if (hotel && hotel.trang_thai !== "HOAT_DONG") {
      setBookingWarning("Khách sạn này hiện tạm ngừng nhận đặt phòng trực tuyến.");
      return;
    }
    if (availabilityError) {
      setBookingWarning(availabilityError);
      return;
    }
    const availableForType = availableRooms.filter(
      (r) => r.id_loai_phong === roomType.id_loai_phong,
    );
    const preferredRoomId = selectedRoomByType[roomType.id_loai_phong];
    const matchingRoom =
      availableForType.find((r) => r.id_phong === preferredRoomId) || availableForType[0];

    if (!matchingRoom) {
      setBookingWarning(
        `Hạng phòng "${roomType.ten_loai_phong}" hiện không còn phòng trống phù hợp trong khoảng ${checkIn} → ${checkOut}. Vui lòng đổi ngày, giảm số khách hoặc chọn hạng phòng khác.`,
      );
      return;
    }

    const query = new URLSearchParams({
      hotel_id: hotelId.toString(),
      hotel_name: hotel?.ten_khach_san || "",
      room_type_id: roomType.id_loai_phong.toString(),
      room_type_name: roomType.ten_loai_phong,
      room_id: matchingRoom.id_phong.toString(),
      room_number: matchingRoom.so_phong || `P.${matchingRoom.id_phong}`,
      price_per_night: roomType.gia_co_ban_mot_dem.toString(),
      check_in: checkIn,
      check_out: checkOut,
      nights: nights.toString(),
    });

    router.push(`/booking/checkout?${query.toString()}`);
  };

  const handleShare = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({
          title: hotel?.ten_khach_san || "LuxeStay",
          url: window.location.href,
        });
      } else if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(window.location.href);
        setInlineToast("Đã sao chép liên kết khách sạn!");
      }
    } catch {
      // User cancelled share sheet
    }
  };

  const handleToggleFavorite = () => {
    const saved = toggleFavoriteHotelId(hotelId);
    setIsFavorite(saved);
    setInlineToast(saved ? "Đã lưu vào danh sách yêu thích." : "Đã bỏ khỏi danh sách yêu thích.");
  };

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center">
        <div className="inline-block w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-slate-500 font-medium">
          Đang tải thông tin khách sạn & kiểm tra phòng trống...
        </p>
      </div>
    );
  }

  if (errorMessage || !hotel) {
    return (
      <div className="max-w-2xl mx-auto my-20 p-8 rounded-3xl bg-white border border-rose-200 text-center space-y-4 shadow-sm">
        <div className="w-16 h-16 rounded-full bg-rose-50 flex items-center justify-center mx-auto text-rose-500">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Không thể tải thông tin khách sạn</h2>
        <p className="text-sm text-slate-500">
          {errorMessage || "Khách sạn không tồn tại hoặc máy chủ tạm thời gián đoạn."}
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={() => fetchHotelDetail()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md transition-all"
          >
            <RefreshCw className="w-4 h-4" />
            Thử lại
          </button>
          <Link
            href="/search"
            className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
          >
            Quay lại danh sách
          </Link>
        </div>
      </div>
    );
  }

  const infoSections = Array.isArray(hotel.thong_tin)
    ? hotel.thong_tin.filter((t) => t.noi_dung && t.noi_dung.trim())
    : [];
  const amenityGroups = Array.isArray(hotel.danh_muc_tien_ich)
    ? hotel.danh_muc_tien_ich.filter(
        (g) => Array.isArray(g.chi_tiet_tien_nghi) && g.chi_tiet_tien_nghi.length > 0,
      )
    : [];
  const policies = Array.isArray(hotel.quy_tac) ? hotel.quy_tac : [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Inline toast */}
      {inlineToast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-2xl bg-slate-900 text-white text-xs font-semibold shadow-2xl"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{inlineToast}</span>
        </div>
      )}

      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          <Link href="/" className="hover:text-indigo-600">
            Trang chủ
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <Link
            href={`/search?city=${encodeURIComponent(hotel.thanh_pho || "")}`}
            className="hover:text-indigo-600"
          >
            {hotel.thanh_pho || "Việt Nam"}
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-slate-900 line-clamp-1">{hotel.ten_khach_san}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleShare}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            Chia sẻ
          </button>
          <button
            type="button"
            onClick={handleToggleFavorite}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors ${
              isFavorite
                ? "border-rose-200 bg-rose-50 text-rose-600"
                : "border-slate-200 bg-white text-slate-700 hover:bg-rose-50 hover:text-rose-600"
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${isFavorite ? "fill-current" : ""}`} />
            {isFavorite ? "Đã lưu" : "Lưu"}
          </button>
        </div>
      </div>

      {bookingWarning && (
        <div className="flex items-center gap-2.5 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold">
          <AlertCircle className="w-5 h-5 shrink-0 text-amber-600" />
          <span>{bookingWarning}</span>
        </div>
      )}

      {/* Hotel Title & Address */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2">
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${
              hotel.trang_thai === "HOAT_DONG"
                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                : "bg-amber-50 border-amber-200 text-amber-800"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {hotel.trang_thai === "HOAT_DONG"
              ? "Đang mở đặt phòng"
              : hotel.trang_thai === "TAM_DUNG"
                ? "Tạm ngừng kinh doanh"
                : hotel.trang_thai === "CHO_DUYET"
                  ? "Đang chờ phê duyệt"
                  : "Không nhận đặt phòng"}
          </div>
          <h1 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight">
            {hotel.ten_khach_san}
          </h1>
          <div className="flex items-center gap-1.5 text-xs sm:text-sm text-slate-600">
            <MapPin className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              {[hotel.dia_chi, hotel.phuong_xa, hotel.quan_huyen, hotel.thanh_pho]
                .filter(Boolean)
                .join(", ")}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setLightboxIndex(0)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 self-start md:self-auto"
        >
          <Images className="w-4 h-4 text-indigo-600" />
          Xem thư viện ảnh ({galleryImages.length})
        </button>
      </div>

      {/* PHOTO GALLERY using real hotel.hinh_anh */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 h-[340px] sm:h-[440px] rounded-3xl overflow-hidden shadow-lg">
        <button
          type="button"
          onClick={() => setLightboxIndex(0)}
          className="md:col-span-7 h-full relative overflow-hidden group text-left"
        >
          <img
            src={galleryImages[0]}
            alt={hotel.ten_khach_san}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent pointer-events-none" />
        </button>

        <div className="hidden md:grid md:col-span-5 grid-rows-2 gap-3 h-full">
          {galleryImages.slice(1, 3).map((img, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setLightboxIndex(idx + 1)}
              className="relative h-full overflow-hidden group"
            >
              <img
                src={img}
                alt={`${hotel.ten_khach_san} ${idx + 2}`}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              {idx === 1 && galleryImages.length > 3 && (
                <div className="absolute inset-0 bg-slate-950/45 flex items-center justify-center text-white font-extrabold text-sm">
                  +{galleryImages.length - 3} ảnh khác
                </div>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Booking Date & Guests Bar */}
      <div className="bg-gradient-to-r from-indigo-50 via-sky-50 to-indigo-50 border border-indigo-100 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="flex items-center gap-2.5">
              <Calendar className="w-5 h-5 text-indigo-600 shrink-0" />
              <span className="text-xs sm:text-sm font-semibold text-slate-800">
                Ngày lưu trú: <strong className="text-indigo-900">{checkIn}</strong> →{" "}
                <strong className="text-indigo-900">{checkOut}</strong> ({nights} đêm)
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-700">
              <Users className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>{numGuests} khách</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setDateError("");
              setDraftCheckIn(checkIn);
              setDraftCheckOut(checkOut);
              setDraftGuests(numGuests);
              setIsEditingDates((prev) => !prev);
            }}
            className="text-xs font-bold text-indigo-700 bg-white px-3.5 py-2 rounded-xl border border-indigo-200 hover:bg-indigo-600 hover:text-white transition-colors self-start sm:self-auto"
          >
            {isEditingDates ? "Đóng chỉnh sửa" : "Thay đổi ngày & số khách"}
          </button>
        </div>

        {isEditingDates && (
          <form
            onSubmit={handleApplyDates}
            className="pt-3 border-t border-indigo-100 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Ngày nhận phòng
              </label>
              <input
                type="date"
                value={draftCheckIn}
                min={getTodayDateString(0)}
                onChange={(e) => {
                  const nextIn = e.target.value;
                  setDraftCheckIn(nextIn);
                  setDateError("");
                  if (nextIn && (!draftCheckOut || nextIn >= draftCheckOut)) {
                    const d = new Date(`${nextIn}T00:00:00Z`);
                    d.setUTCDate(d.getUTCDate() + 1);
                    setDraftCheckOut(d.toISOString().slice(0, 10));
                  }
                }}
                className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-200 text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Ngày trả phòng
              </label>
              <input
                type="date"
                value={draftCheckOut}
                min={draftCheckIn || getTodayDateString(1)}
                onChange={(e) => {
                  setDraftCheckOut(e.target.value);
                  setDateError("");
                }}
                className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-200 text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Tổng số khách
              </label>
              <input
                type="number"
                min={1}
                max={12}
                value={draftGuests}
                onChange={(e) => setDraftGuests(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-200 text-xs font-semibold text-slate-800"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition-colors h-[34px]"
            >
              Kiểm tra phòng trống
            </button>
          </form>
        )}

        {dateError && <p className="text-xs font-semibold text-rose-600">{dateError}</p>}
      </div>

      {/* Main Details & Room Types Selection */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Description, Amenities & Room Types */}
        <div className="lg:col-span-8 space-y-8">
          {/* Overview Description & Real Amenities */}
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-5">
            <h2 className="text-lg font-extrabold text-slate-900">Giới thiệu khách sạn</h2>
            {infoSections.length > 0 ? (
              <div className="space-y-3">
                {infoSections.map((info) => (
                  <div key={info.id_thong_tin} className="space-y-1">
                    {infoSections.length > 1 && (
                      <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                        {info.loai_thong_tin}
                      </h3>
                    )}
                    <p className="text-sm text-slate-600 leading-relaxed">{info.noi_dung}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Khách sạn chưa cập nhật mô tả chi tiết.
              </p>
            )}

            {amenityGroups.length > 0 && (
              <div className="space-y-4 pt-5 border-t border-slate-100">
                {amenityGroups.map((group) => (
                  <div key={group.id_danh_muc} className="space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                      {group.ten_danh_muc}
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {group.chi_tiet_tien_nghi.map((item) => (
                        <span
                          key={item.id_tien_nghi}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50/70 text-indigo-900 border border-indigo-100 text-xs font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600" />
                          {item.ten_tien_ich}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ROOM TYPES LIST */}
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  Chọn hạng phòng & số phòng
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Giá niêm yết mỗi đêm từ Room Service · Thuế VAT 10% sẽ được tính rõ tại bước thanh toán
                </p>
              </div>
              <span
                className={`px-3 py-1.5 rounded-full text-xs font-bold ${
                  availabilityError
                    ? "bg-rose-100 text-rose-800"
                    : availableRooms.length > 0
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-700"
                }`}
              >
                {availabilityError
                  ? "Chưa xác minh được"
                  : availableRooms.length > 0
                    ? `${availableRooms.length} phòng trống phù hợp`
                    : "Hết phòng phù hợp"}
              </span>
            </div>

            {availabilityError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                {availabilityError}
                <button
                  type="button"
                  onClick={() => void fetchHotelDetail()}
                  className="ml-2 font-semibold underline"
                >
                  Thử lại
                </button>
              </div>
            )}
            {roomTypeError && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                {roomTypeError}
              </div>
            )}

            <div className="space-y-5">
              {roomTypes.map((type, index) => {
                const availableForType = availableRooms.filter(
                  (room) => room.id_loai_phong === type.id_loai_phong,
                );
                const selectedRoomId =
                  selectedRoomByType[type.id_loai_phong] ?? availableForType[0]?.id_phong;
                const roomCover = galleryImages[(index + 1) % galleryImages.length];
                const totalCapacity =
                  (type.suc_chua_nguoi_lon || 0) + (type.suc_chua_tre_em || 0);
                const estimatedTotal = Math.round(
                  Number(type.gia_co_ban_mot_dem) * nights * 1.1,
                );

                return (
                  <div
                    key={type.id_loai_phong}
                    className="bg-white rounded-3xl border border-slate-200/90 overflow-hidden shadow-xs hover:shadow-md transition-all p-5 sm:p-6"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                      {/* Room Photo */}
                      <div className="md:col-span-4 relative h-48 md:h-auto rounded-2xl overflow-hidden bg-slate-100">
                        <img
                          src={roomCover}
                          alt={type.ten_loai_phong}
                          className="w-full h-full object-cover"
                        />
                        {type.dien_tich_m2 != null && (
                          <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-slate-950/70 backdrop-blur-xs text-white text-[11px] font-semibold">
                            {type.dien_tich_m2} m²
                          </div>
                        )}
                      </div>

                      {/* Room Details */}
                      <div className="md:col-span-8 flex flex-col justify-between space-y-4">
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="text-lg font-extrabold text-slate-900">
                                {type.ten_loai_phong}
                              </h3>
                              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                                {type.mo_ta || "Hạng phòng tiêu chuẩn đầy đủ tiện nghi."}
                              </p>
                            </div>
                          </div>

                          {/* Room Specs */}
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold text-slate-700 pt-2 border-t border-slate-100">
                            <span className="flex items-center gap-1.5">
                              <Users className="w-4 h-4 text-indigo-500" />
                              {type.suc_chua_nguoi_lon} người lớn
                              {type.suc_chua_tre_em ? `, ${type.suc_chua_tre_em} trẻ em` : ""}
                            </span>
                            {type.dien_tich_m2 != null && (
                              <span className="flex items-center gap-1.5">
                                <Maximize2 className="w-4 h-4 text-indigo-500" />
                                {type.dien_tich_m2} m²
                              </span>
                            )}
                            {totalCapacity < numGuests && (
                              <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md text-[11px]">
                                Tối đa {totalCapacity} khách (đang chọn {numGuests})
                              </span>
                            )}
                          </div>

                          {/* Room amenities */}
                          {Array.isArray(type.tien_ich) && type.tien_ich.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {type.tien_ich.map((amenity) => (
                                <span
                                  key={amenity.id_tien_ich}
                                  className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-medium"
                                >
                                  {amenity.ten_tien_ich}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Specific Physical Room Picker */}
                          {availableForType.length > 0 && (
                            <div className="pt-2 space-y-1.5">
                              <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                                <DoorOpen className="w-3.5 h-3.5 text-emerald-600" />
                                Chọn phòng trống ({availableForType.length}):
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {availableForType.map((room) => {
                                  const isSelected = room.id_phong === selectedRoomId;
                                  return (
                                    <button
                                      key={room.id_phong}
                                      type="button"
                                      onClick={() =>
                                        setSelectedRoomByType((prev) => ({
                                          ...prev,
                                          [type.id_loai_phong]: room.id_phong,
                                        }))
                                      }
                                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                                        isSelected
                                          ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                                          : "bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50"
                                      }`}
                                    >
                                      Phòng {room.so_phong}
                                      {room.tang ? ` · Tầng ${room.tang}` : ""}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Price & Booking Button */}
                        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-end justify-between gap-4">
                          <div>
                            <div className="flex items-baseline gap-1.5">
                              <span className="text-xl font-black text-indigo-700">
                                {formatVND(type.gia_co_ban_mot_dem)}
                              </span>
                              <span className="text-xs text-slate-400">/đêm</span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              Dự kiến {nights} đêm (gồm 10% VAT):{" "}
                              <strong className="text-slate-800">{formatVND(estimatedTotal)}</strong>
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleBookNow(type)}
                            disabled={
                              hotel.trang_thai !== "HOAT_DONG" ||
                              Boolean(availabilityError) ||
                              availableForType.length === 0
                            }
                            className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-md shadow-indigo-600/20 active:scale-95 transition-all disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {hotel.trang_thai !== "HOAT_DONG"
                              ? "Tạm ngừng nhận khách"
                              : availableForType.length === 0
                                ? "Hết phòng"
                                : "Chọn phòng & Đặt ngay"}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Real Policies & Hotel Contact Card */}
        <div className="lg:col-span-4 space-y-6">
          {/* Hotel Policies Card */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs space-y-4">
            <h3 className="text-base font-extrabold text-slate-900">
              Chính sách & Quy định khách sạn
            </h3>

            {policies.length > 0 ? (
              <div className="space-y-3 text-xs">
                {policies.map((policy) => (
                  <div
                    key={policy.id_quy_tac}
                    className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">{policy.ten}</span>
                      {policy.gia_tri_chon && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 font-bold text-[11px] shrink-0">
                          {policy.gia_tri_chon}
                        </span>
                      )}
                    </div>
                    {policy.mo_ta && (
                      <p className="text-slate-600 leading-relaxed">{policy.mo_ta}</p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2.5 text-xs text-slate-600">
                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50">
                  <span className="font-semibold text-slate-700">Giờ nhận phòng</span>
                  <span className="font-extrabold text-indigo-600">Từ 14:00</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50">
                  <span className="font-semibold text-slate-700">Giờ trả phòng</span>
                  <span className="font-extrabold text-indigo-600">Trước 12:00</span>
                </div>
              </div>
            )}

            <div className="space-y-2 pt-3 border-t border-slate-100 text-xs">
              <p className="flex items-center gap-2 text-slate-700 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                Xuất trình CCCD/Hộ chiếu cùng mã QR E-Ticket khi nhận phòng
              </p>
              <p className="flex items-center gap-2 text-slate-700 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                Phòng được giữ chỗ an toàn 15 phút trong lúc xác thực thanh toán
              </p>
            </div>
          </div>

          {/* Real Hotel Contact Card */}
          <div className="bg-gradient-to-br from-slate-900 to-indigo-950 text-white rounded-3xl p-6 shadow-xl space-y-4">
            <div>
              <h3 className="text-base font-bold">Liên hệ trực tiếp khách sạn</h3>
              {hotel.ten_nguoi_lien_he && (
                <p className="text-xs text-indigo-200 mt-1">
                  Đại diện: <strong className="text-white">{hotel.ten_nguoi_lien_he}</strong>
                </p>
              )}
            </div>

            <div className="space-y-2.5 text-xs text-indigo-100">
              {hotel.sdt_khach_san && (
                <a
                  href={`tel:${hotel.sdt_khach_san}`}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/10 hover:bg-white/15 transition-colors"
                >
                  <Phone className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="font-semibold">{hotel.sdt_khach_san}</span>
                </a>
              )}
              {hotel.email_khach_san && (
                <a
                  href={`mailto:${hotel.email_khach_san}`}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/10 hover:bg-white/15 transition-colors"
                >
                  <Mail className="w-4 h-4 text-sky-400 shrink-0" />
                  <span className="font-semibold truncate">{hotel.email_khach_san}</span>
                </a>
              )}
            </div>

            <a
              href={`tel:${hotel.sdt_khach_san || "19008888"}`}
              className="w-full inline-flex items-center justify-center py-2.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-xs hover:bg-amber-300 transition-colors"
            >
              Gọi lễ tân: {hotel.sdt_khach_san || "1900 8888"}
            </a>
          </div>
        </div>
      </div>

      {/* Photo Lightbox Modal */}
      {lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxIndex(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            aria-label="Đóng xem ảnh"
            className="absolute top-5 right-5 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <X className="w-6 h-6" />
          </button>

          {galleryImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex(
                    (lightboxIndex - 1 + galleryImages.length) % galleryImages.length,
                  );
                }}
                aria-label="Ảnh trước"
                className="absolute left-4 sm:left-8 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((lightboxIndex + 1) % galleryImages.length);
                }}
                aria-label="Ảnh tiếp theo"
                className="absolute right-4 sm:right-8 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            </>
          )}

          <div
            className="max-w-5xl max-h-[85vh] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={galleryImages[lightboxIndex]}
              alt={`${hotel.ten_khach_san} - ảnh ${lightboxIndex + 1}`}
              className="max-h-[78vh] w-auto rounded-2xl object-contain shadow-2xl"
            />
            <span className="text-xs font-semibold text-slate-300">
              {lightboxIndex + 1} / {galleryImages.length} · {hotel.ten_khach_san}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function HotelDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const hotelId = parseInt(id, 10);

  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto px-4 py-16 text-center text-slate-400">
          Đang tải thông tin khách sạn & phòng trống...
        </div>
      }
    >
      <HotelDetailContent hotelId={hotelId} />
    </Suspense>
  );
}
