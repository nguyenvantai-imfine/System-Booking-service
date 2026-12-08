import { apiClient } from "@/lib/api";
import type { KhachSanBrief, KhachSanDetail, LoaiPhongDetail } from "@repo/types";

export interface EnrichedHotel extends KhachSanBrief {
  coverImage: string;
  description: string;
  amenities: string[];
  minPrice: number | null;
  maxPrice: number | null;
  roomTypeCount: number;
  maxGuestCapacity: number;
  detail?: KhachSanDetail;
  roomTypes?: LoaiPhongDetail[];
}

export const FALLBACK_HOTEL_IMAGES = [
  "https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=1200&q=80",
];

export function extractHotelImages(detail?: KhachSanDetail | null, hotelId = 1): string[] {
  const images = Array.isArray(detail?.hinh_anh) ? [...detail.hinh_anh] : [];
  images.sort((a, b) => {
    if (a.la_anh_chinh !== b.la_anh_chinh) return a.la_anh_chinh ? -1 : 1;
    return (a.thu_tu ?? 0) - (b.thu_tu ?? 0);
  });
  const urls = images
    .map((img) => img.duong_dan_anh?.trim())
    .filter((url): url is string => Boolean(url));

  if (urls.length > 0) return urls;
  return [FALLBACK_HOTEL_IMAGES[Math.abs(hotelId) % FALLBACK_HOTEL_IMAGES.length]];
}

export function extractHotelDescription(detail?: KhachSanDetail | null): string {
  const infos = Array.isArray(detail?.thong_tin) ? detail.thong_tin : [];
  const intro =
    infos.find((item) => item.noi_dung && item.noi_dung.trim().length > 0)?.noi_dung?.trim() || "";
  return intro;
}

export function extractHotelAmenities(detail?: KhachSanDetail | null): string[] {
  const groups = Array.isArray(detail?.danh_muc_tien_ich) ? detail.danh_muc_tien_ich : [];
  const names = groups.flatMap((group) =>
    Array.isArray(group.chi_tiet_tien_nghi)
      ? group.chi_tiet_tien_nghi
          .map((item) => item.ten_tien_ich?.trim())
          .filter((name): name is string => Boolean(name))
      : [],
  );
  return Array.from(new Set(names));
}

export async function enrichHotels(hotels: KhachSanBrief[]): Promise<EnrichedHotel[]> {
  return Promise.all(
    hotels.map(async (hotel) => {
      const [detailRes, roomTypesRes] = await Promise.allSettled([
        apiClient.getHotelById(hotel.id_khach_san),
        apiClient.getRoomTypesByHotel(hotel.id_khach_san),
      ]);

      const detail = detailRes.status === "fulfilled" ? detailRes.value : undefined;
      const roomTypes =
        roomTypesRes.status === "fulfilled" && Array.isArray(roomTypesRes.value)
          ? roomTypesRes.value
          : [];

      const prices = roomTypes
        .map((rt) => Number(rt.gia_co_ban_mot_dem))
        .filter((price) => Number.isFinite(price) && price > 0);

      const maxGuestCapacity = roomTypes.reduce((max, rt) => {
        const cap = (rt.suc_chua_nguoi_lon || 0) + (rt.suc_chua_tre_em || 0);
        return Math.max(max, cap);
      }, 0);

      const coverImage =
        hotel.anh_dai_dien || extractHotelImages(detail, hotel.id_khach_san)[0];

      return {
        ...hotel,
        coverImage,
        description: extractHotelDescription(detail),
        amenities: extractHotelAmenities(detail),
        minPrice: prices.length > 0 ? Math.min(...prices) : null,
        maxPrice: prices.length > 0 ? Math.max(...prices) : null,
        roomTypeCount: roomTypes.length,
        maxGuestCapacity,
        detail,
        roomTypes,
      };
    }),
  );
}

const FAVORITES_KEY = "luxestay_favorite_hotels";

export function getFavoriteHotelIds(): number[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.map(Number).filter((id) => Number.isInteger(id) && id > 0)
      : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteHotelId(hotelId: number): boolean {
  const current = new Set(getFavoriteHotelIds());
  let saved = false;
  if (current.has(hotelId)) {
    current.delete(hotelId);
    saved = false;
  } else {
    current.add(hotelId);
    saved = true;
  }
  if (typeof window !== "undefined") {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(Array.from(current)));
  }
  return saved;
}
