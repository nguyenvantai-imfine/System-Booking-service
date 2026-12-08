"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { MapPin, ChevronRight, Heart, BedDouble, Users, Sparkles } from "lucide-react";
import { formatVND } from "@/lib/utils";
import {
  type EnrichedHotel,
  FALLBACK_HOTEL_IMAGES,
  getFavoriteHotelIds,
  toggleFavoriteHotelId,
} from "@/lib/hotel-enrichment";

interface HotelCardProps {
  hotel: EnrichedHotel | {
    id_khach_san: number;
    ten_khach_san: string;
    dia_chi?: string | null;
    quan_huyen?: string | null;
    thanh_pho?: string | null;
    anh_dai_dien?: string | null;
    coverImage?: string;
    description?: string;
    amenities?: string[];
    minPrice?: number | null;
    roomTypeCount?: number;
    maxGuestCapacity?: number;
  };
  checkIn?: string;
  checkOut?: string;
  adults?: number;
  childrenCount?: number;
  rooms?: number;
  availableRoomCount?: number | null;
  onFavoriteChange?: () => void;
}

export function HotelCard({
  hotel,
  checkIn,
  checkOut,
  adults,
  childrenCount,
  rooms,
  availableRoomCount,
  onFavoriteChange,
}: HotelCardProps) {
  const [isFavorite, setIsFavorite] = useState(false);

  useEffect(() => {
    setIsFavorite(getFavoriteHotelIds().includes(hotel.id_khach_san));
  }, [hotel.id_khach_san]);

  const coverImage =
    hotel.coverImage ||
    hotel.anh_dai_dien ||
    FALLBACK_HOTEL_IMAGES[Math.abs(hotel.id_khach_san) % FALLBACK_HOTEL_IMAGES.length];

  const amenities = Array.isArray(hotel.amenities) ? hotel.amenities : [];
  const minPrice = typeof hotel.minPrice === "number" ? hotel.minPrice : null;

  const query = new URLSearchParams();
  if (checkIn) query.set("check_in", checkIn);
  if (checkOut) query.set("check_out", checkOut);
  if (adults && adults > 0) query.set("adults", String(adults));
  if (childrenCount && childrenCount > 0) query.set("children", String(childrenCount));
  if (rooms && rooms > 0) query.set("rooms", String(rooms));
  const detailUrl = `/hotels/${hotel.id_khach_san}${query.toString() ? `?${query.toString()}` : ""}`;

  const handleToggleFavorite = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const nextState = toggleFavoriteHotelId(hotel.id_khach_san);
    setIsFavorite(nextState);
    onFavoriteChange?.();
  };

  return (
    <article className="group bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-xs hover:shadow-xl hover:shadow-indigo-950/8 transition-all duration-300 flex flex-col md:flex-row">
      {/* Image thumbnail */}
      <Link
        href={detailUrl}
        className="relative md:w-80 lg:w-[340px] h-60 md:h-auto shrink-0 overflow-hidden bg-slate-100 block"
      >
        <img
          src={coverImage}
          alt={hotel.ten_khach_san}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          loading="lazy"
        />
        {typeof availableRoomCount === "number" && (
          <span
            className={`absolute bottom-3 left-3 px-2.5 py-1 rounded-full text-[11px] font-bold shadow-sm backdrop-blur-xs ${
              availableRoomCount > 0
                ? "bg-emerald-600/90 text-white"
                : "bg-rose-600/90 text-white"
            }`}
          >
            {availableRoomCount > 0 ? `Còn ${availableRoomCount} phòng trống` : "Hết phòng ngày này"}
          </span>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/55 via-transparent to-slate-950/15" />

        {/* City badge */}
        <div className="absolute top-3.5 left-3.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/65 backdrop-blur-md text-white text-[11px] font-semibold">
          <MapPin className="w-3 h-3 text-amber-400" />
          <span>{hotel.thanh_pho || "Việt Nam"}</span>
        </div>

        {/* Favorite toggle */}
        <button
          type="button"
          onClick={handleToggleFavorite}
          aria-label={isFavorite ? "Bỏ khỏi danh sách yêu thích" : "Lưu vào danh sách yêu thích"}
          className={`absolute top-3.5 right-3.5 w-9 h-9 rounded-full backdrop-blur-md flex items-center justify-center transition-all shadow-sm ${
            isFavorite
              ? "bg-rose-500 text-white scale-105"
              : "bg-white/85 text-slate-700 hover:bg-white hover:text-rose-500"
          }`}
        >
          <Heart className={`w-4 h-4 ${isFavorite ? "fill-current" : ""}`} />
        </button>

        {/* Room types badge */}
        {typeof hotel.roomTypeCount === "number" && hotel.roomTypeCount > 0 && (
          <div className="absolute bottom-3 left-3.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/90 backdrop-blur-xs text-slate-800 text-[11px] font-bold shadow-xs">
            <BedDouble className="w-3.5 h-3.5 text-indigo-600" />
            <span>{hotel.roomTypeCount} hạng phòng</span>
          </div>
        )}
      </Link>

      {/* Content */}
      <div className="flex-1 p-5 sm:p-6 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          {/* Header Title */}
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <Link href={detailUrl}>
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 group-hover:text-indigo-600 transition-colors line-clamp-1">
                  {hotel.ten_khach_san}
                </h3>
              </Link>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-1">
                <MapPin className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <span className="line-clamp-1">
                  {[hotel.dia_chi, hotel.quan_huyen, hotel.thanh_pho]
                    .filter(Boolean)
                    .join(", ") || "Việt Nam"}
                </span>
              </div>
            </div>

            {typeof hotel.maxGuestCapacity === "number" && hotel.maxGuestCapacity > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-bold shrink-0">
                <Users className="w-3.5 h-3.5 text-slate-500" />
                Tối đa {hotel.maxGuestCapacity} khách
              </span>
            )}
          </div>

          {/* Real Description snippet */}
          <p className="text-xs sm:text-sm text-slate-600 line-clamp-2 leading-relaxed">
            {hotel.description ||
              "Không gian lưu trú tiện nghi, vị trí thuận tiện cho cả nghỉ dưỡng và công tác."}
          </p>

          {/* Real Amenities tags */}
          {amenities.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {amenities.slice(0, 4).map((amenity) => (
                <span
                  key={amenity}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50/70 text-indigo-800 border border-indigo-100/80 text-[11px] font-semibold"
                >
                  <Sparkles className="w-3 h-3 text-indigo-500" />
                  {amenity}
                </span>
              ))}
              {amenities.length > 4 && (
                <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-semibold">
                  +{amenities.length - 4} tiện ích
                </span>
              )}
            </div>
          )}
        </div>

        {/* Pricing and Action */}
        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] text-slate-500 font-medium">
              {minPrice !== null ? "Giá mỗi đêm từ (chưa gồm 10% VAT)" : "Giá phòng"}
            </p>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-xl sm:text-2xl font-black text-indigo-700 tracking-tight">
                {minPrice === null ? "Xem chi tiết giá" : formatVND(minPrice)}
              </span>
              {minPrice !== null && (
                <span className="text-xs text-slate-400 font-medium">/đêm</span>
              )}
            </div>
          </div>

          <Link
            href={detailUrl}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-indigo-600/20 hover:shadow-indigo-600/30 active:scale-[0.98] transition-all"
          >
            <span>Xem phòng trống</span>
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </article>
  );
}
