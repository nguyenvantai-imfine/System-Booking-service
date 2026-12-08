"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  MapPin,
  Calendar,
  Users,
  Search,
  ChevronDown,
  Plus,
  Minus,
  X,
} from "lucide-react";
import { addDaysDateString, getTodayDateString } from "@/lib/utils";

interface SearchBarProps {
  initialCity?: string;
  initialKeyword?: string;
  initialCheckIn?: string;
  initialCheckOut?: string;
  initialAdults?: number;
  initialChildren?: number;
  initialRooms?: number;
  compact?: boolean;
}

const POPULAR_CITIES = [
  "Đà Nẵng",
  "Hà Nội",
  "TP. Hồ Chí Minh",
  "Phú Quốc",
  "Đà Lạt",
  "Nha Trang",
];

function resolveCanonicalCity(value: string): string | null {
  const normalized = value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
  if (!normalized) return null;
  const matched = POPULAR_CITIES.find((c) => {
    const normCity = c
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");
    return normCity === normalized || (normCity.includes(normalized) && normalized.length >= 4);
  });
  return matched || null;
}

export function SearchBar({
  initialCity = "",
  initialKeyword = "",
  initialCheckIn = "",
  initialCheckOut = "",
  initialAdults = 2,
  initialChildren = 0,
  initialRooms = 1,
  compact = false,
}: SearchBarProps) {
  const router = useRouter();
  const containerRef = useRef<HTMLFormElement>(null);

  const [destination, setDestination] = useState(initialCity || initialKeyword);
  const [checkIn, setCheckIn] = useState(initialCheckIn || getTodayDateString(0));
  const [checkOut, setCheckOut] = useState(initialCheckOut || getTodayDateString(1));
  const [adults, setAdults] = useState(initialAdults);
  const [children, setChildren] = useState(initialChildren);
  const [rooms, setRooms] = useState(initialRooms);

  const [showGuestPopover, setShowGuestPopover] = useState(false);
  const [showCitySuggestions, setShowCitySuggestions] = useState(false);

  // Sync state when URL params change on /search
  useEffect(() => {
    setDestination(initialCity || initialKeyword);
  }, [initialCity, initialKeyword]);

  useEffect(() => {
    if (initialCheckIn) setCheckIn(initialCheckIn);
    if (initialCheckOut) setCheckOut(initialCheckOut);
  }, [initialCheckIn, initialCheckOut]);

  useEffect(() => {
    setAdults(initialAdults);
    setChildren(initialChildren);
    setRooms(initialRooms);
  }, [initialAdults, initialChildren, initialRooms]);

  // Close popovers on outside click
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setShowCitySuggestions(false);
        setShowGuestPopover(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowGuestPopover(false);
    setShowCitySuggestions(false);

    const query = new URLSearchParams();
    const trimmed = destination.trim();
    if (trimmed) {
      const canonicalCity = resolveCanonicalCity(trimmed);
      if (canonicalCity) {
        query.set("city", canonicalCity);
      } else {
        query.set("keyword", trimmed);
      }
    }
    const safeCheckIn = checkIn || getTodayDateString(0);
    const safeCheckOut =
      checkOut && checkOut > safeCheckIn ? checkOut : addDaysDateString(safeCheckIn, 1);
    query.set("check_in", safeCheckIn);
    query.set("check_out", safeCheckOut);
    if (adults) query.set("adults", adults.toString());
    if (children) query.set("children", children.toString());
    if (rooms) query.set("rooms", rooms.toString());

    router.push(`/search?${query.toString()}`);
  };

  return (
    <form
      ref={containerRef}
      onSubmit={handleSearchSubmit}
      className={`w-full bg-white rounded-2xl md:rounded-3xl shadow-xl shadow-slate-900/10 border border-slate-200/90 p-2 sm:p-2.5 relative z-30 ${
        compact ? "" : "md:p-3"
      }`}
    >
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
        {/* Destination / Hotel Keyword Input */}
        <div className="md:col-span-4 relative">
          <div
            onClick={() => {
              setShowCitySuggestions(true);
              setShowGuestPopover(false);
            }}
            className="flex items-center gap-3 px-3.5 py-2 rounded-xl hover:bg-slate-50 cursor-pointer border border-transparent focus-within:border-indigo-500 focus-within:bg-indigo-50/20 transition-all"
          >
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0 text-left">
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                Điểm đến hoặc tên khách sạn
              </label>
              <input
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                onFocus={() => {
                  setShowCitySuggestions(true);
                  setShowGuestPopover(false);
                }}
                placeholder="Đà Nẵng, Hà Nội, Grand Ocean..."
                className="w-full text-sm font-semibold text-slate-900 placeholder-slate-400 focus:outline-none bg-transparent truncate"
              />
            </div>
            {destination && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setDestination("");
                }}
                aria-label="Xóa từ khóa"
                className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200/60"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick Destination Dropdown */}
          {showCitySuggestions && (
            <div className="absolute left-0 top-full mt-2 w-full sm:w-80 rounded-2xl bg-white border border-slate-200 shadow-2xl p-3 z-50 text-left">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-2 py-1">
                Thành phố có sẵn
              </p>
              <div className="grid grid-cols-2 gap-1.5 mt-1">
                {POPULAR_CITIES.map((dest) => (
                  <button
                    key={dest}
                    type="button"
                    onClick={() => {
                      setDestination(dest);
                      setShowCitySuggestions(false);
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 text-left transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span className="truncate">{dest}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Date Range Inputs */}
        <div className="md:col-span-4 grid grid-cols-2 gap-2 border-y md:border-y-0 md:border-x border-slate-100 py-1.5 md:py-0 md:px-2">
          {/* Check-in */}
          <div className="flex items-center gap-2 px-2 py-1.5 rounded-xl hover:bg-slate-50">
            <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0 text-left">
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                Nhận phòng
              </label>
              <input
                type="date"
                required
                value={checkIn}
                min={getTodayDateString(0)}
                onChange={(e) => {
                  const val = e.target.value;
                  setCheckIn(val);
                  if (val && val >= checkOut) {
                    setCheckOut(addDaysDateString(val, 1));
                  }
                }}
                className="w-full text-xs font-bold text-slate-900 focus:outline-none bg-transparent"
              />
            </div>
          </div>

          {/* Check-out */}
          <div className="flex items-center gap-2 px-2 py-1.5 rounded-xl hover:bg-slate-50">
            <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0 text-left">
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                Trả phòng
              </label>
              <input
                type="date"
                required
                value={checkOut}
                min={addDaysDateString(checkIn || getTodayDateString(0), 1)}
                onChange={(e) => setCheckOut(e.target.value)}
                className="w-full text-xs font-bold text-slate-900 focus:outline-none bg-transparent"
              />
            </div>
          </div>
        </div>

        {/* Guests & Room Popover */}
        <div className="md:col-span-3 relative">
          <button
            type="button"
            onClick={() => {
              setShowGuestPopover(!showGuestPopover);
              setShowCitySuggestions(false);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-50 cursor-pointer transition-colors text-left"
          >
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                Số khách & Phòng
              </span>
              <p className="text-xs font-bold text-slate-900 truncate">
                {adults} người lớn{children > 0 ? `, ${children} trẻ em` : ""} · {rooms} phòng
              </p>
            </div>
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          {showGuestPopover && (
            <div className="absolute right-0 top-full mt-2 w-72 rounded-2xl bg-white border border-slate-200 shadow-2xl p-4 z-50 space-y-4 text-left">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-slate-800">Người lớn</p>
                  <p className="text-xs text-slate-400">Từ 12 tuổi trở lên</p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={adults <= 1}
                    onClick={() => setAdults(adults - 1)}
                    className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-sm font-bold w-4 text-center">{adults}</span>
                  <button
                    type="button"
                    disabled={adults >= 10}
                    onClick={() => setAdults(adults + 1)}
                    className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <div>
                  <p className="text-sm font-bold text-slate-800">Trẻ em</p>
                  <p className="text-xs text-slate-400">Dưới 12 tuổi</p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={children <= 0}
                    onClick={() => setChildren(children - 1)}
                    className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-sm font-bold w-4 text-center">{children}</span>
                  <button
                    type="button"
                    disabled={children >= 6}
                    onClick={() => setChildren(children + 1)}
                    className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <div>
                  <p className="text-sm font-bold text-slate-800">Số phòng</p>
                  <p className="text-xs text-slate-400">Số lượng phòng dự kiến</p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={rooms <= 1}
                    onClick={() => setRooms(rooms - 1)}
                    className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-sm font-bold w-4 text-center">{rooms}</span>
                  <button
                    type="button"
                    disabled={rooms >= 5}
                    onClick={() => setRooms(rooms + 1)}
                    className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowGuestPopover(false)}
                className="w-full py-2 bg-indigo-50 text-indigo-700 rounded-xl font-bold text-xs hover:bg-indigo-100 transition-colors"
              >
                Xong
              </button>
            </div>
          )}
        </div>

        {/* Submit Search Button */}
        <div className="md:col-span-1 flex justify-center">
          <button
            type="submit"
            aria-label="Tìm kiếm khách sạn"
            className="w-full md:w-12 h-11 md:h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center shadow-md shadow-indigo-600/25 active:scale-95 transition-all font-bold gap-2 md:gap-0"
          >
            <Search className="w-5 h-5" />
            <span className="md:hidden text-sm">Tìm khách sạn</span>
          </button>
        </div>
      </div>
    </form>
  );
}
