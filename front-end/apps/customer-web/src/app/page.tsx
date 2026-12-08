"use client";

import React, { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { SearchBar } from "@/components/SearchBar";
import { HotelCard } from "@/components/HotelCard";
import { apiClient } from "@/lib/api";
import { enrichHotels, type EnrichedHotel } from "@/lib/hotel-enrichment";
import {
  Sparkles,
  ShieldCheck,
  Clock,
  QrCode,
  Compass,
  ArrowRight,
  Flame,
  AlertCircle,
  RefreshCw,
  Building2,
} from "lucide-react";

const POPULAR_DESTINATIONS = [
  {
    name: "Đà Nẵng",
    image:
      "https://images.unsplash.com/photo-1559592413-7cec4d0cae2b?auto=format&fit=crop&w=800&q=80",
    tag: "Biển Mỹ Khê & Bà Nà",
  },
  {
    name: "Hà Nội",
    image:
      "https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=800&q=80",
    tag: "Phố Cổ & Di Sản",
  },
  {
    name: "TP. Hồ Chí Minh",
    image:
      "https://images.unsplash.com/photo-1583417319070-4a69db38a482?auto=format&fit=crop&w=800&q=80",
    tag: "Sôi Động & Hiện Đại",
  },
  {
    name: "Phú Quốc",
    image:
      "https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=800&q=80",
    tag: "Đảo Ngọc Hoàng Hôn",
  },
  {
    name: "Đà Lạt",
    image:
      "https://images.unsplash.com/photo-1605649487212-47bdab064df8?auto=format&fit=crop&w=800&q=80",
    tag: "Rừng Thông & Sương Mù",
  },
  {
    name: "Nha Trang",
    image:
      "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=800&q=80",
    tag: "Vịnh Biển Xanh",
  },
];

function normalizeText(value?: string | null): string {
  return (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}

export default function HomePage() {
  const [hotels, setHotels] = useState<EnrichedHotel[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [activeCityTab, setActiveCityTab] = useState<string>("all");

  const fetchFeaturedHotels = async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const res = await apiClient.getHotels({ page: 1, page_size: 12, trang_thai: "HOAT_DONG" });
      const raw = Array.isArray(res?.items) ? res.items : [];
      const enriched = await enrichHotels(raw);
      setHotels(enriched);
    } catch (err: any) {
      console.error("Could not fetch hotels from API:", err);
      setErrorMessage("Không thể kết nối đến máy chủ. Vui lòng thử lại sau.");
      setHotels([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchFeaturedHotels();
  }, []);

  const cityTabs = useMemo(() => {
    const cities = Array.from(
      new Set(hotels.map((h) => h.thanh_pho).filter((c): c is string => Boolean(c))),
    );
    return ["all", ...cities];
  }, [hotels]);

  const visibleHotels = useMemo(() => {
    if (activeCityTab === "all") return hotels;
    return hotels.filter((h) => h.thanh_pho === activeCityTab);
  }, [hotels, activeCityTab]);

  const countHotelsInCity = (cityName: string) => {
    const target = normalizeText(cityName);
    return hotels.filter((h) => normalizeText(h.thanh_pho).includes(target)).length;
  };

  return (
    <div className="space-y-16 sm:space-y-20 pb-20">
      {/* 1. HERO SECTION */}
      <section className="relative min-h-[580px] flex items-center justify-center pt-10 pb-20 px-4 sm:px-6 lg:px-8 overflow-hidden bg-slate-950">
        <div className="absolute inset-0 z-0">
          <img
            src="https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=2000&q=85"
            alt="Luxury Hotel Resort"
            className="w-full h-full object-cover opacity-40 scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-slate-950/30" />
          <div className="absolute inset-0 bg-gradient-to-r from-indigo-950/80 via-transparent to-slate-950/75" />
        </div>

        <div className="relative z-10 max-w-5xl mx-auto text-center space-y-6 w-full">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 border border-white/15 text-amber-200 text-xs font-bold tracking-wider uppercase backdrop-blur-md">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            Hệ thống đặt phòng trực tuyến LuxeStay
          </div>

          <h1 className="text-3xl sm:text-5xl md:text-6xl font-black text-white tracking-tight leading-[1.12]">
            Chọn Không Gian Nghỉ Dưỡng <br className="hidden sm:inline" />
            <span className="bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text text-transparent">
              Kiểm Tra Phòng Trống Tức Thì
            </span>
          </h1>

          <p className="text-sm sm:text-base text-slate-200/90 max-w-2xl mx-auto font-medium leading-relaxed">
            Tìm khách sạn theo điểm đến và ngày lưu trú thực tế, giữ chỗ tự động 15 phút chống trùng phòng và nhận vé điện tử QR ngay sau khi xác thực OTP.
          </p>

          {/* Floating Search Bar */}
          <div className="pt-3 max-w-4xl mx-auto">
            <SearchBar />
          </div>

          {/* Core Guarantees */}
          <div className="pt-4 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs text-slate-300 font-medium">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" /> Giá niêm yết minh bạch từ Room Service
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-400" /> Giữ phòng an toàn 15 phút
            </span>
            <span className="flex items-center gap-1.5">
              <QrCode className="w-4 h-4 text-sky-400" /> E-Ticket & QR check-in tự động
            </span>
          </div>
        </div>
      </section>

      {/* 2. POPULAR DESTINATIONS */}
      <section id="destinations" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
          <div>
            <div className="flex items-center gap-2 text-indigo-600 font-bold text-xs uppercase tracking-wider">
              <Compass className="w-4 h-4" />
              Điểm đến yêu thích
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">
              Khám Phá Các Thành Phố Du Lịch
            </h2>
          </div>
          <Link
            href="/search"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-indigo-600 hover:text-indigo-800 transition-colors"
          >
            <span>Xem tất cả khách sạn</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {POPULAR_DESTINATIONS.map((dest) => {
            const realCount = countHotelsInCity(dest.name);
            return (
              <Link
                key={dest.name}
                href={`/search?city=${encodeURIComponent(dest.name)}`}
                className="group relative h-60 rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 hover:-translate-y-1"
              >
                <img
                  src={dest.image}
                  alt={dest.name}
                  className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/35 to-transparent" />
                <div className="absolute bottom-3 left-3 right-3 text-white">
                  <p className="text-[10px] text-amber-300 font-bold tracking-wider uppercase">
                    {dest.tag}
                  </p>
                  <h3 className="text-base font-extrabold tracking-tight mt-0.5">
                    {dest.name}
                  </h3>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    {isLoading
                      ? "Đang cập nhật..."
                      : realCount > 0
                        ? `${realCount} khách sạn đang mở`
                        : "Khám phá điểm đến"}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. FEATURED HOTELS SECTION */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 text-indigo-600 font-bold text-xs uppercase tracking-wider">
              <Building2 className="w-4 h-4 text-indigo-600" />
              Đang mở đặt phòng
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">
              Khách Sạn & Resort Nổi Bật
            </h2>
          </div>
          <Link
            href="/search"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-indigo-600 hover:text-indigo-800 transition-colors"
          >
            <span>Tìm kiếm nâng cao</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Quick City Filter Pills */}
        {!isLoading && cityTabs.length > 2 && (
          <div className="flex flex-wrap items-center gap-2 mb-6">
            {cityTabs.map((cityName) => (
              <button
                key={cityName}
                type="button"
                onClick={() => setActiveCityTab(cityName)}
                className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all ${
                  activeCityTab === cityName
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                {cityName === "all" ? `Tất cả (${hotels.length})` : cityName}
              </button>
            ))}
          </div>
        )}

        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-56 bg-slate-200/70 rounded-3xl animate-pulse"
              />
            ))}
          </div>
        ) : errorMessage ? (
          <div className="text-center py-16 bg-white rounded-3xl border border-rose-200 p-8 space-y-4 shadow-xs">
            <div className="w-16 h-16 rounded-full bg-rose-50 flex items-center justify-center mx-auto text-rose-500">
              <AlertCircle className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              Không thể tải danh sách khách sạn
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {errorMessage}
            </p>
            <button
              onClick={() => fetchFeaturedHotels()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-600/20 transition-all"
            >
              <RefreshCw className="w-4 h-4" />
              Thử lại
            </button>
          </div>
        ) : visibleHotels.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-3xl border border-slate-200">
            <p className="text-slate-500">Chưa có khách sạn nào đang hoạt động.</p>
          </div>
        ) : (
          <div className="space-y-5">
            {visibleHotels.map((hotel) => (
              <HotelCard key={hotel.id_khach_san} hotel={hotel} />
            ))}
          </div>
        )}
      </section>

      {/* 4. PROMOTIONAL BANNER */}
      <section id="promotions" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative rounded-3xl overflow-hidden bg-gradient-to-r from-slate-900 via-indigo-950 to-sky-950 text-white p-8 sm:p-12 shadow-2xl border border-white/10">
          <div className="absolute -right-10 -bottom-10 w-96 h-96 bg-sky-500/20 rounded-full blur-3xl pointer-events-none" />
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400 text-slate-950 font-bold text-xs uppercase">
                <Flame className="w-3.5 h-3.5 fill-slate-950" /> Ưu Đãi Mùa Du Lịch 2026
              </div>
              <h3 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
                Đặt Phòng Nhanh Chóng Tại Đà Nẵng, Phú Quốc & Đà Lạt
              </h3>
              <p className="text-sm text-indigo-100/90 leading-relaxed">
                Kiểm tra chính xác từng phòng vật lý còn trống theo ngày, thanh toán linh hoạt qua VNPAY / MoMo / Thẻ tín dụng và nhận vé QR check-in ngay lập tức.
              </p>
            </div>
            <div className="shrink-0">
              <Link
                href="/search?city=Đà Nẵng"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-sm hover:bg-amber-300 transition-all shadow-lg"
              >
                Khám Phá Đà Nẵng
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
