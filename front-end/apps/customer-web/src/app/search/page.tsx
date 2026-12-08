"use client";

import React, { useEffect, useCallback, useState, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { SearchBar } from "@/components/SearchBar";
import { HotelCard } from "@/components/HotelCard";
import { apiClient } from "@/lib/api";
import {
  enrichHotels,
  getFavoriteHotelIds,
  type EnrichedHotel,
} from "@/lib/hotel-enrichment";
import {
  SlidersHorizontal,
  RefreshCw,
  SearchX,
  AlertCircle,
  Heart,
  Users,
  Sparkles,
  Check,
} from "lucide-react";

function SearchContent() {
  const searchParams = useSearchParams();

  const city = searchParams.get("city") || "";
  const keyword = searchParams.get("keyword") || "";
  const checkIn = searchParams.get("check_in") || "";
  const checkOut = searchParams.get("check_out") || "";
  const adults = parseInt(searchParams.get("adults") || "2", 10);
  const children = parseInt(searchParams.get("children") || "0", 10);
  const rooms = parseInt(searchParams.get("rooms") || "1", 10);
  const totalGuests = adults + children;

  const [hotels, setHotels] = useState<EnrichedHotel[]>([]);
  const [availabilityByHotel, setAvailabilityByHotel] = useState<Record<number, number>>({});
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  // Interactive Filter States
  const [selectedPriceRange, setSelectedPriceRange] = useState<string>("all");
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [matchGuestCapacity, setMatchGuestCapacity] = useState(false);
  const [sortBy, setSortBy] = useState<string>("popular");
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);

  useEffect(() => {
    setFavoriteIds(getFavoriteHotelIds());
  }, []);

  const fetchHotels = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const queryParams: any = { page: 1, page_size: 30, trang_thai: "HOAT_DONG" };
      if (city) queryParams.city = city;
      if (keyword) queryParams.keyword = keyword;

      let res = await apiClient.getHotels(queryParams);
      let rawItems = Array.isArray(res?.items) ? res.items : [];

      // Fallback: if searching by `city` returned 0, try matching hotel name/address via `keyword`
      if (rawItems.length === 0 && city && !keyword) {
        res = await apiClient.getHotels({
          page: 1,
          page_size: 30,
          trang_thai: "HOAT_DONG",
          keyword: city,
        });
        rawItems = Array.isArray(res?.items) ? res.items : [];
      }

      const enriched = await enrichHotels(rawItems);
      setHotels(enriched);

      // Kiểm tra phòng trống thực tế nếu người dùng đã chọn khoảng ngày hợp lệ
      if (checkIn && checkOut && checkOut > checkIn && enriched.length > 0) {
        const availEntries = await Promise.all(
          enriched.map(async (h) => {
            try {
              const avail = await apiClient.getAvailableRooms({
                hotel_id: h.id_khach_san,
                check_in: checkIn,
                check_out: checkOut,
                num_guests: totalGuests > 0 ? totalGuests : undefined,
              });
              return [h.id_khach_san, Array.isArray(avail) ? avail.length : 0] as const;
            } catch {
              return null;
            }
          }),
        );
        const map: Record<number, number> = {};
        availEntries.forEach((entry) => {
          if (entry) map[entry[0]] = entry[1];
        });
        setAvailabilityByHotel(map);
      } else {
        setAvailabilityByHotel({});
      }
    } catch (err: any) {
      console.error("API search error:", err);
      setErrorMessage("Không thể kết nối đến máy chủ. Vui lòng thử lại sau.");
      setHotels([]);
      setAvailabilityByHotel({});
    } finally {
      setIsLoading(false);
    }
  }, [city, keyword, checkIn, checkOut, totalGuests]);

  useEffect(() => {
    fetchHotels();
  }, [fetchHotels]);

  // Dynamic list of all real amenities across loaded hotels
  const availableAmenities = useMemo(() => {
    const counts = new Map<string, number>();
    hotels.forEach((hotel) => {
      hotel.amenities.forEach((a) => {
        counts.set(a, (counts.get(a) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"))
      .map(([name, count]) => ({ name, count }));
  }, [hotels]);

  const toggleAmenity = (amenity: string) => {
    setSelectedAmenities((prev) =>
      prev.includes(amenity) ? prev.filter((item) => item !== amenity) : [...prev, amenity],
    );
  };

  const resetFilters = () => {
    setSelectedPriceRange("all");
    setSelectedAmenities([]);
    setOnlyFavorites(false);
    setMatchGuestCapacity(false);
    setOnlyAvailable(false);
  };

  const hasActiveFilters =
    selectedPriceRange !== "all" ||
    selectedAmenities.length > 0 ||
    onlyFavorites ||
    matchGuestCapacity ||
    onlyAvailable;

  // Client-side Filter & Sort using REAL enriched data from Hotel + Room Service
  const filteredHotels = useMemo(() => {
    let result = [...hotels];

    if (selectedPriceRange === "under1m") {
      result = result.filter((h) => h.minPrice !== null && h.minPrice < 1000000);
    } else if (selectedPriceRange === "1m-2m") {
      result = result.filter(
        (h) => h.minPrice !== null && h.minPrice >= 1000000 && h.minPrice <= 2000000,
      );
    } else if (selectedPriceRange === "2m-4m") {
      result = result.filter(
        (h) => h.minPrice !== null && h.minPrice > 2000000 && h.minPrice <= 4000000,
      );
    } else if (selectedPriceRange === "above4m") {
      result = result.filter((h) => h.minPrice !== null && h.minPrice > 4000000);
    }

    if (selectedAmenities.length > 0) {
      result = result.filter((hotel) =>
        selectedAmenities.every((am) => hotel.amenities.includes(am)),
      );
    }

    if (onlyFavorites) {
      result = result.filter((hotel) => favoriteIds.includes(hotel.id_khach_san));
    }

    if (matchGuestCapacity) {
      result = result.filter(
        (hotel) => hotel.maxGuestCapacity >= totalGuests,
      );
    }

    if (onlyAvailable && checkIn && checkOut && checkOut > checkIn) {
      result = result.filter(
        (hotel) => (availabilityByHotel[hotel.id_khach_san] ?? 0) >= Math.max(1, rooms || 1),
      );
    }

    if (sortBy === "price_asc") {
      result.sort(
        (a, b) =>
          (a.minPrice ?? Number.POSITIVE_INFINITY) -
          (b.minPrice ?? Number.POSITIVE_INFINITY),
      );
    } else if (sortBy === "price_desc") {
      result.sort(
        (a, b) =>
          (b.minPrice ?? Number.NEGATIVE_INFINITY) -
          (a.minPrice ?? Number.NEGATIVE_INFINITY),
      );
    } else if (sortBy === "name_asc") {
      result.sort((a, b) => a.ten_khach_san.localeCompare(b.ten_khach_san, "vi"));
    }

    return result;
  }, [
    hotels,
    selectedPriceRange,
    selectedAmenities,
    onlyFavorites,
    matchGuestCapacity,
    onlyAvailable,
    availabilityByHotel,
    checkIn,
    checkOut,
    rooms,
    favoriteIds,
    totalGuests,
    sortBy,
  ]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Compact Search Bar */}
      <div>
        <SearchBar
          initialCity={city}
          initialKeyword={keyword}
          initialCheckIn={checkIn}
          initialCheckOut={checkOut}
          initialAdults={adults}
          initialChildren={children}
          initialRooms={rooms}
          compact
        />
      </div>

      {/* Main Layout: Filters + Results */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Sidebar Filters */}
        <aside className="lg:col-span-3 space-y-6">
          <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs space-y-6 sticky top-24">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                <SlidersHorizontal className="w-5 h-5 text-indigo-600" />
                <span>Bộ lọc tìm kiếm</span>
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Đặt lại
                </button>
              )}
            </div>

            {/* Quick Toggles */}
            <div className="space-y-2.5">
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 hover:bg-indigo-50/50 cursor-pointer select-none transition-colors">
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <Heart
                    className={`w-4 h-4 ${
                      onlyFavorites ? "fill-rose-500 text-rose-500" : "text-rose-500"
                    }`}
                  />
                  Đã lưu yêu thích ({favoriteIds.length})
                </span>
                <input
                  type="checkbox"
                  checked={onlyFavorites}
                  onChange={(e) => setOnlyFavorites(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 hover:bg-indigo-50/50 cursor-pointer select-none transition-colors">
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <Users className="w-4 h-4 text-indigo-600" />
                  Đủ chỗ cho {totalGuests} khách
                </span>
                <input
                  type="checkbox"
                  checked={matchGuestCapacity}
                  onChange={(e) => setMatchGuestCapacity(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300"
                />
              </label>

              {checkIn && checkOut && checkOut > checkIn && (
                <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 hover:bg-emerald-50/60 cursor-pointer select-none transition-colors">
                  <span className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <Check className="w-4 h-4 text-emerald-600" />
                    Chỉ hiện còn phòng ({rooms} phòng)
                  </span>
                  <input
                    type="checkbox"
                    checked={onlyAvailable}
                    onChange={(e) => setOnlyAvailable(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                  />
                </label>
              )}
            </div>

            {/* Price Range Filter */}
            <div className="space-y-3 pt-4 border-t border-slate-100">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Khoảng giá mỗi đêm
              </h4>
              <div className="space-y-2">
                {[
                  { id: "all", label: "Tất cả mức giá" },
                  { id: "under1m", label: "Dưới 1.000.000 ₫" },
                  { id: "1m-2m", label: "1.000.000 ₫ – 2.000.000 ₫" },
                  { id: "2m-4m", label: "2.000.000 ₫ – 4.000.000 ₫" },
                  { id: "above4m", label: "Trên 4.000.000 ₫" },
                ].map((item) => (
                  <label
                    key={item.id}
                    className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none"
                  >
                    <input
                      type="radio"
                      name="priceRange"
                      checked={selectedPriceRange === item.id}
                      onChange={() => setSelectedPriceRange(item.id)}
                      className="w-4 h-4 text-indigo-600 focus:ring-indigo-500 border-slate-300"
                    />
                    <span className="text-xs font-medium">{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Real Interactive Amenities Filter */}
            {availableAmenities.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                  Tiện ích khách sạn
                </h4>
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {availableAmenities.map(({ name, count }) => {
                    const checked = selectedAmenities.includes(name);
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => toggleAmenity(name)}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-all text-left border ${
                          checked
                            ? "bg-indigo-50 border-indigo-300 text-indigo-800 font-semibold"
                            : "bg-white border-slate-200/70 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                              checked
                                ? "bg-indigo-600 border-indigo-600 text-white"
                                : "border-slate-300 bg-white"
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <span className="truncate">{name}</span>
                        </span>
                        <span className="text-[11px] text-slate-400 shrink-0">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Right Hotel Results */}
        <div className="lg:col-span-9 space-y-6">
          {/* Results Summary Bar */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900">
                {city
                  ? `Khách sạn tại ${city}`
                  : keyword
                    ? `Kết quả tìm kiếm "${keyword}"`
                    : "Tất cả khách sạn đang hoạt động"}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Tìm thấy{" "}
                <span className="font-bold text-indigo-600">
                  {filteredHotels.length}
                </span>{" "}
                khách sạn phù hợp
                {checkIn && checkOut ? ` · ${checkIn} → ${checkOut}` : ""}
              </p>
            </div>

            {/* Sort Select */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500 whitespace-nowrap">
                Sắp xếp:
              </span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="popular">Mặc định</option>
                <option value="price_asc">Giá: Thấp đến Cao</option>
                <option value="price_desc">Giá: Cao đến Thấp</option>
                <option value="name_asc">Tên khách sạn (A–Z)</option>
              </select>
            </div>
          </div>

          {/* Cards List */}
          {isLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-56 bg-white rounded-3xl border border-slate-200 animate-pulse"
                />
              ))}
            </div>
          ) : errorMessage ? (
            <div className="text-center py-16 bg-white rounded-3xl border border-rose-200 p-8 space-y-4 shadow-xs">
              <div className="w-16 h-16 rounded-full bg-rose-50 flex items-center justify-center mx-auto text-rose-500">
                <AlertCircle className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">
                Không thể kết nối đến máy chủ
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {errorMessage}
              </p>
              <button
                onClick={() => fetchHotels()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-600/20 transition-all"
              >
                <RefreshCw className="w-4 h-4" />
                Thử lại
              </button>
            </div>
          ) : filteredHotels.length === 0 ? (
            <div className="text-center py-20 bg-white rounded-3xl border border-slate-200 p-8 space-y-4">
              <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                <SearchX className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">
                Không tìm thấy khách sạn phù hợp
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Hãy thử nới rộng khoảng giá, bỏ chọn tiện ích hoặc tìm kiếm tại tất cả thành phố.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-xs shadow-md shadow-indigo-600/20 hover:bg-indigo-700 transition-all"
                >
                  Xóa bộ lọc & Xem lại
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {filteredHotels.map((hotel) => (
                <HotelCard
                  key={hotel.id_khach_san}
                  hotel={hotel}
                  checkIn={checkIn}
                  checkOut={checkOut}
                  adults={adults}
                  childrenCount={children}
                  rooms={rooms}
                  availableRoomCount={
                    Object.prototype.hasOwnProperty.call(availabilityByHotel, hotel.id_khach_san)
                      ? availabilityByHotel[hotel.id_khach_san]
                      : null
                  }
                  onFavoriteChange={() => setFavoriteIds(getFavoriteHotelIds())}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto px-4 py-16 text-center text-slate-400">
          Đang tải kết quả tìm kiếm...
        </div>
      }
    >
      <SearchContent />
    </Suspense>
  );
}
