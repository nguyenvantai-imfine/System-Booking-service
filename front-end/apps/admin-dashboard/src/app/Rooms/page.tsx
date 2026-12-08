"use client";

import { PageHeader, TableRegion, Dialog } from "@/components/AdminUI";

import { useEffect, useState, useCallback, useMemo } from "react";
import {
  Search,
  Filter,
  Plus,
  Trash2,
  Bed,
  Building2,
  Users,
  DollarSign,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  AlertCircle,
  X,
  RefreshCw,
  SlidersHorizontal,
  Layers,
} from "lucide-react";
import { apiClient, getApiErrorMessage, isPartnerRole } from "@/lib/api";
import type {
  PhongItem,
  TrangThaiPhong,
  KhachSanBrief,
  LoaiPhongDetail,
  BatchCreateRoomsInput,
  CreateLoaiPhongInput,
} from "@repo/types";

type SortField = "so_phong" | "hotel" | "roomType" | "price" | "capacity" | "status";
type SortOrder = "asc" | "desc";

async function loadRoomTypesForHotels(hotels: KhachSanBrief[]) {
  const failedHotelIds: number[] = [];
  const roomTypesByHotel = await Promise.all(
    hotels.map(async (hotel) => {
      try {
        const types = await apiClient.getRoomTypesByHotel(hotel.id_khach_san);
        return Array.isArray(types) ? types : [];
      } catch (error) {
        failedHotelIds.push(hotel.id_khach_san);
        console.error(
          `Không thể tải loại phòng khách sạn ${hotel.id_khach_san}:`,
          error,
        );
        return [];
      }
    }),
  );
  return { roomTypes: roomTypesByHotel.flat(), failedHotelIds };
}

export default function RoomsPage() {
  // Dữ liệu danh sách phòng
  const [rooms, setRooms] = useState<PhongItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  // Dữ liệu tham chiếu khách sạn & loại phòng
  const [hotels, setHotels] = useState<KhachSanBrief[]>([]);
  const [hotelsLoaded, setHotelsLoaded] = useState(false);
  const [partnerMode, setPartnerMode] = useState(false);
  const [roomTypes, setRoomTypes] = useState<LoaiPhongDetail[]>([]);
  const [roomTypesRefreshKey, setRoomTypesRefreshKey] = useState(0);

  // Bộ lọc & Tìm kiếm
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [hotelFilter, setHotelFilter] = useState<string>("all");
  const [roomTypeFilter, setRoomTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortField, setSortField] = useState<SortField>("so_phong");
  const [sortOrder, setSortOrder] = useState<SortOrder>("asc");

  // Trạng thái giao diện
  const [isLoading, setIsLoading] = useState(true);
  const [roomsLoadError, setRoomsLoadError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const ALLOWED_STATUS_TRANSITIONS: Record<TrangThaiPhong, TrangThaiPhong[]> = {
    AVAILABLE: ["AVAILABLE", "OCCUPIED", "MAINTENANCE", "INACTIVE"],
    OCCUPIED: ["OCCUPIED", "AVAILABLE"],
    MAINTENANCE: ["MAINTENANCE", "AVAILABLE", "INACTIVE"],
    INACTIVE: ["INACTIVE", "AVAILABLE"],
  };

  // Modal tạo hàng loạt phòng (Batch Create)
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [batchForm, setBatchForm] = useState<{
    hotel_id: number;
    type_id: number;
    prefix: string;
    tang: number;
    from_number: number;
    to_number: number;
  }>({
    hotel_id: 0,
    type_id: 0,
    prefix: "P.",
    tang: 1,
    from_number: 101,
    to_number: 110,
  });

  // Modal tạo loại phòng mới (Create Room Type)
  const [isTypeModalOpen, setIsTypeModalOpen] = useState(false);
  const [newTypeForm, setNewTypeForm] = useState<CreateLoaiPhongInput & { hotel_id: number }>({
    hotel_id: 0,
    ten_loai_phong: "",
    mo_ta: "",
    suc_chua_nguoi_lon: 2,
    suc_chua_tre_em: 1,
    gia_co_ban_mot_dem: 1000000,
    dien_tich_m2: 30,
  });

  // Debounce tìm kiếm
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedKeyword(searchTerm);
      setPage(1);
    }, 350);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  // Tự tắt thông báo toast sau 3s
  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Tải danh sách khách sạn (Partner chỉ tải khách sạn của chính mình)
  useEffect(() => {
    const loadHotels = async () => {
      const partner = isPartnerRole();
      setPartnerMode(partner);
      try {
        const firstPage = partner
          ? await apiClient.getMyHotels({ page: 1, page_size: 100 })
          : await apiClient.getHotels({ page: 1, page_size: 100 });
        const remainingPages = await Promise.all(
          Array.from(
            { length: Math.max(0, firstPage.total_pages - 1) },
            (_, index) =>
              partner
                ? apiClient.getMyHotels({ page: index + 2, page_size: 100 })
                : apiClient.getHotels({ page: index + 2, page_size: 100 }),
          ),
        );
        const allHotels = [
          ...(Array.isArray(firstPage.items) ? firstPage.items : []),
          ...remainingPages.flatMap((result) =>
            Array.isArray(result.items) ? result.items : [],
          ),
        ];

        setHotels(allHotels);
        if (allHotels.length > 0) {
          setBatchForm((prev) => ({
            ...prev,
            hotel_id: allHotels[0].id_khach_san,
          }));
          setNewTypeForm((prev) => ({
            ...prev,
            hotel_id: allHotels[0].id_khach_san,
          }));
        }
      } catch (err) {
        console.error("Lỗi khi tải danh sách khách sạn:", err);
      } finally {
        setHotelsLoaded(true);
      }
    };
    loadHotels();
  }, []);

  // Tải loại phòng cho modal; bộ lọc bảng không điều khiển form tạo phòng.
  useEffect(() => {
    let cancelled = false;

    const loadRoomTypes = async () => {
      try {
        if (hotels.length === 0) {
          setRoomTypes([]);
          return;
        }
        const result = await loadRoomTypesForHotels(hotels);
        if (!cancelled) {
          setRoomTypes(result.roomTypes);
          if (result.failedHotelIds.length > 0) {
            setToastMessage({
              type: "error",
              text: `Không thể tải loại phòng của khách sạn: ${result.failedHotelIds.join(", ")}.`,
            });
          }
        }
      } catch (err) {
        if (!cancelled) {
          setRoomTypes([]);
          setToastMessage({
            type: "error",
            text:
              err instanceof Error
                ? err.message
                : "Không thể tải danh sách loại phòng.",
          });
        }
      }
    };
    void loadRoomTypes();

    return () => {
      cancelled = true;
    };
  }, [hotels, roomTypesRefreshKey]);

  const batchRoomTypes = useMemo(
    () => roomTypes.filter((roomType) => roomType.id_khach_san === batchForm.hotel_id),
    [roomTypes, batchForm.hotel_id],
  );

  useEffect(() => {
    if (batchRoomTypes.some((roomType) => roomType.id_loai_phong === batchForm.type_id)) {
      return;
    }
    setBatchForm((current) => ({
      ...current,
      type_id: batchRoomTypes[0]?.id_loai_phong ?? 0,
    }));
  }, [batchForm.hotel_id, batchForm.type_id, batchRoomTypes]);

  // Hàm tải dữ liệu danh sách phòng từ Room Service
  const fetchRooms = useCallback(async () => {
    const isPartner = partnerMode || isPartnerRole();
    if (isPartner && !hotelsLoaded) return;
    setIsLoading(true);
    try {
      if (isPartner && hotelFilter === "all") {
        if (hotels.length === 0) {
          setRooms([]);
          setTotal(0);
          setTotalPages(1);
          setRoomsLoadError(null);
          return;
        }
        const results = await Promise.all(
          hotels.map((h) =>
            apiClient.getRooms({
              hotel_id: h.id_khach_san,
              room_type_id: roomTypeFilter !== "all" ? Number(roomTypeFilter) : undefined,
              status: statusFilter !== "all" ? (statusFilter as TrangThaiPhong) : undefined,
              keyword: debouncedKeyword || undefined,
              page: 1,
              page_size: 100,
            }),
          ),
        );
        const merged = results.flatMap((r) => (Array.isArray(r.items) ? r.items : []));
        const calcTotalPages = Math.max(1, Math.ceil(merged.length / pageSize));
        const safePage = Math.min(page, calcTotalPages);
        if (safePage !== page) {
          setPage(safePage);
        }
        const start = (safePage - 1) * pageSize;
        setRooms(merged.slice(start, start + pageSize));
        setTotal(merged.length);
        setTotalPages(calcTotalPages);
        setRoomsLoadError(null);
      } else {
        const res = await apiClient.getRooms({
          hotel_id: hotelFilter !== "all" ? Number(hotelFilter) : undefined,
          room_type_id: roomTypeFilter !== "all" ? Number(roomTypeFilter) : undefined,
          status: statusFilter !== "all" ? (statusFilter as TrangThaiPhong) : undefined,
          keyword: debouncedKeyword || undefined,
          page,
          page_size: pageSize,
        });

        setRooms(res.items);
        setTotal(res.total);
        setTotalPages(res.total_pages || 1);
        setRoomsLoadError(null);
      }
    } catch (err: any) {
      const message =
        getApiErrorMessage(err, "Không thể tải danh sách phòng từ Room Service.");
      setRoomsLoadError(message);
      setToastMessage({
        type: "error",
        text: message,
      });
    } finally {
      setIsLoading(false);
    }
  }, [page, hotelFilter, roomTypeFilter, statusFilter, debouncedKeyword, partnerMode, hotelsLoaded, hotels]);

  useEffect(() => {
    fetchRooms();
  }, [fetchRooms]);

  // Thao tác đổi trạng thái phòng trực tiếp
  const handleChangeStatus = async (room: PhongItem, newStatus: TrangThaiPhong) => {
    try {
      await apiClient.changeRoomStatus(room.id_phong, newStatus);
      setToastMessage({
        type: "success",
        text: `Đã đổi trạng thái phòng ${room.so_phong} sang "${newStatus}".`,
      });
      fetchRooms();
    } catch (err: any) {
      setToastMessage({
        type: "error",
        text: getApiErrorMessage(err, "Đổi trạng thái phòng thất bại."),
      });
    }
  };

  // Thao tác ngừng khai thác phòng (chuyển INACTIVE)
  const handleDeleteRoom = async (room: PhongItem) => {
    if (room.trang_thai === "OCCUPIED" || room.trang_thai === "INACTIVE") return;
    if (!confirm(`Bạn có chắc muốn ngừng khai thác phòng "${room.so_phong}" (chuyển sang INACTIVE)?`)) return;
    try {
      await apiClient.deleteRoom(room.id_phong);
      setToastMessage({
        type: "success",
        text: `Đã chuyển phòng "${room.so_phong}" sang trạng thái Ngừng khai thác (INACTIVE).`,
      });
      fetchRooms();
    } catch (err: any) {
      setToastMessage({
        type: "error",
        text: getApiErrorMessage(err, "Ngừng khai thác phòng thất bại."),
      });
    }
  };

  // Xử lý tạo hàng loạt phòng
  const handleBatchCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!batchRoomTypes.some((roomType) => roomType.id_loai_phong === batchForm.type_id)) {
      setToastMessage({
        type: "error",
        text: "Vui lòng chọn hạng phòng thuộc khách sạn đã chọn.",
      });
      return;
    }
    setIsSubmitting(true);
    try {
      const input: BatchCreateRoomsInput = {
        prefix: batchForm.prefix,
        tang: Number(batchForm.tang),
        from_number: Number(batchForm.from_number),
        to_number: Number(batchForm.to_number),
      };
      const created = await apiClient.batchCreateRooms(batchForm.type_id, input);
      setToastMessage({
        type: "success",
        text: `Đã tạo thành công ${created.length} phòng vật lý mới!`,
      });
      setIsBatchModalOpen(false);
      fetchRooms();
    } catch (err: any) {
      setFormError(getApiErrorMessage(err, "Tạo hàng loạt phòng thất bại."));
      setToastMessage({
        type: "error",
        text: getApiErrorMessage(err, "Tạo hàng loạt phòng thất bại."),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Xử lý tạo loại phòng mới
  const handleCreateRoomType = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newTypeForm.hotel_id || hotels.length === 0) {
      const msg = "Bạn chưa có khách sạn nào để tạo hạng phòng. Vui lòng tạo khách sạn trước.";
      setFormError(msg);
      setToastMessage({ type: "error", text: msg });
      return;
    }
    setIsSubmitting(true);
    try {
      await apiClient.createRoomType(newTypeForm.hotel_id, {
        ten_loai_phong: newTypeForm.ten_loai_phong,
        mo_ta: newTypeForm.mo_ta,
        suc_chua_nguoi_lon: Number(newTypeForm.suc_chua_nguoi_lon),
        suc_chua_tre_em: Number(newTypeForm.suc_chua_tre_em),
        gia_co_ban_mot_dem: Number(newTypeForm.gia_co_ban_mot_dem),
        dien_tich_m2: newTypeForm.dien_tich_m2 ? Number(newTypeForm.dien_tich_m2) : undefined,
      });
      setToastMessage({
        type: "success",
        text: `Đã tạo hạng phòng "${newTypeForm.ten_loai_phong}" thành công!`,
      });
      setNewTypeForm((prev) => ({
        ...prev,
        ten_loai_phong: "",
        mo_ta: "",
        suc_chua_nguoi_lon: 2,
        suc_chua_tre_em: 1,
        gia_co_ban_mot_dem: 1000000,
        dien_tich_m2: 30,
      }));
      setIsTypeModalOpen(false);
      setRoomTypesRefreshKey((current) => current + 1);
    } catch (err: any) {
      setFormError(getApiErrorMessage(err, "Tạo hạng phòng thất bại."));
      setToastMessage({
        type: "error",
        text: getApiErrorMessage(err, "Không thể tạo loại phòng mới."),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Sắp xếp
  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder("asc");
    }
  };

  const getHotelName = useCallback(
    (hotelId: number) => {
      const hotel = hotels.find((item) => item.id_khach_san === hotelId);
      return hotel?.ten_khach_san ?? `Khách sạn #${hotelId}`;
    },
    [hotels],
  );

  const sortedRooms = useMemo(() => {
    const collator = new Intl.Collator("vi", {
      numeric: true,
      sensitivity: "base",
    });
    const direction = sortOrder === "asc" ? 1 : -1;

    return [...rooms].sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case "so_phong":
          comparison = collator.compare(a.so_phong, b.so_phong);
          break;
        case "hotel": {
          const hotelName = (hotelId: number) =>
            hotels.find((hotel) => hotel.id_khach_san === hotelId)
              ?.ten_khach_san ?? `Khách sạn #${hotelId}`;
          comparison = collator.compare(
            hotelName(a.id_khach_san),
            hotelName(b.id_khach_san),
          );
          break;
        }
        case "roomType":
          comparison = collator.compare(
            a.loai_phong?.ten_loai_phong ?? "",
            b.loai_phong?.ten_loai_phong ?? "",
          );
          break;
        case "price":
          comparison =
            Number(a.loai_phong?.gia_co_ban_mot_dem ?? 0) -
            Number(b.loai_phong?.gia_co_ban_mot_dem ?? 0);
          break;
        case "capacity":
          comparison =
            (a.loai_phong?.suc_chua_nguoi_lon ?? 0) +
            (a.loai_phong?.suc_chua_tre_em ?? 0) -
            ((b.loai_phong?.suc_chua_nguoi_lon ?? 0) +
              (b.loai_phong?.suc_chua_tre_em ?? 0));
          break;
        case "status":
          comparison = collator.compare(a.trang_thai, b.trang_thai);
          break;
      }

      return comparison * direction;
    });
  }, [hotels, rooms, sortField, sortOrder]);

  const getStatusBadge = (status: TrangThaiPhong) => {
    switch (status) {
      case "AVAILABLE":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            AVAILABLE (Trống)
          </span>
        );
      case "OCCUPIED":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
            OCCUPIED (Đang ở)
          </span>
        );
      case "MAINTENANCE":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
            MAINTENANCE (Bảo trì)
          </span>
        );
      case "INACTIVE":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
            INACTIVE (Tạm ngưng)
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="admin-page" data-page="Rooms">
      <PageHeader title="Phòng & hạng phòng" description="Quản lý danh mục phòng, sức chứa và tình trạng khai thác."><button
              onClick={() => { setFormError(null); setIsTypeModalOpen(true); }}
              className="flex items-center gap-1.5 px-3.5 py-2 border border-indigo-600 text-indigo-600 hover:bg-indigo-50 rounded-xl text-sm font-semibold transition"
            >
              <Layers className="w-4 h-4" />
              <span>+ Hạng Phòng</span>
            </button><button
              onClick={() => { setFormError(null); setIsBatchModalOpen(true); }}
              className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              <span>Sinh Phòng Tự Động</span>
            </button></PageHeader>
      {/* Toast thông báo */}
      {toastMessage && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg border text-sm transition-all ${
            toastMessage.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`} role="status" aria-live="polite" aria-atomic="true"
        >
          {toastMessage.type === "success" ? (
            <CheckCircle className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
          )}
          <span>{toastMessage.text}</span>
          <button onClick={() => setToastMessage(null)} className="ml-2 hover:opacity-75" aria-label="Đóng">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Bộ lọc và Nút Thao tác */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 admin-toolbar">
        <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-center justify-between">
          {/* Ô tìm kiếm */}
          <div className="relative flex-1 w-full lg:max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Tìm theo số phòng, hạng phòng, ghi chú..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 focus:bg-white transition" aria-label="Tìm theo số phòng, hạng phòng, ghi chú..."
            />
          </div>

          {/* Bộ lọc Khách sạn, Loại phòng & Trạng thái */}
          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            {/* Lọc Khách sạn */}
            <div className="flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-slate-400" />
              <select
                value={hotelFilter}
                onChange={(e) => {
                  setHotelFilter(e.target.value);
                  setRoomTypeFilter("all");
                  setPage(1);
                }}
                className="px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white" aria-label="Tất cả Khách sạn"
              >
                <option value="all">Tất cả Khách sạn</option>
                {hotels.map((h) => (
                  <option key={h.id_khach_san} value={h.id_khach_san}>
                    {h.ten_khach_san}
                  </option>
                ))}
              </select>
            </div>

            {/* Lọc Hạng phòng */}
            <div className="flex items-center gap-1.5">
              <Bed className="w-4 h-4 text-slate-400" />
              <select
                value={roomTypeFilter}
                onChange={(e) => {
                  setRoomTypeFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white" aria-label="Tất cả Hạng phòng"
              >
                <option value="all">Tất cả Hạng phòng</option>
                {roomTypes
                  .filter((rt) => hotelFilter === "all" || String(rt.id_khach_san) === hotelFilter)
                  .map((rt) => (
                    <option key={rt.id_loai_phong} value={rt.id_loai_phong}>
                      {hotelFilter === "all"
                        ? `${rt.ten_loai_phong} (${getHotelName(rt.id_khach_san)})`
                        : rt.ten_loai_phong}
                    </option>
                  ))}
              </select>
            </div>

            {/* Lọc Trạng thái */}
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white" aria-label="Tất cả Trạng thái"
            >
              <option value="all">Tất cả Trạng thái</option>
              <option value="AVAILABLE">AVAILABLE (Trống)</option>
              <option value="OCCUPIED">OCCUPIED (Đang ở)</option>
              <option value="MAINTENANCE">MAINTENANCE (Bảo trì)</option>
              <option value="INACTIVE">INACTIVE (Tạm ngưng)</option>
            </select>

            <button
              onClick={() => {
                setSearchTerm("");
                setHotelFilter("all");
                setRoomTypeFilter("all");
                setStatusFilter("all");
                setPage(1);
              }}
              className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-xl hover:bg-slate-50 transition"
            >
              Đặt lại lọc
            </button>

            <button
              onClick={fetchRooms}
              title="Làm mới dữ liệu"
              className="p-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-600 transition" aria-label="Làm mới dữ liệu"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
            </button>

            {/* Nút Tạo Hạng Phòng Mới */}


            {/* Nút Tạo Hàng Loạt Phòng Vật Lý */}

          </div>
        </div>
      </div>

      {/* Bảng Quản lý Danh Sách Phòng */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <TableRegion label="Bảng phòng & hạng phòng" busy={isLoading || searchTerm !== debouncedKeyword}>
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold select-none">
              <tr>
                <th className="px-5 py-3.5" scope="col">ID</th>
                <th
                  className="px-5 py-3.5 cursor-pointer hover:bg-slate-100 transition-colors"
                   scope="col"
                ><button type="button" onClick={() => handleSort("hotel")} className="flex w-full items-center gap-1.5 text-left">
                  <div className="flex items-center gap-1">
                    Khách sạn
                    {sortField === "hotel" &&
                      (sortOrder === "asc" ? (
                        <ChevronUp className="w-4 h-4 text-indigo-600" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-indigo-600" />
                      ))}
                  </div>
                </button></th>
                <th
                  className="px-5 py-3.5 cursor-pointer hover:bg-slate-100 transition-colors"
                   scope="col"
                ><button type="button" onClick={() => handleSort("so_phong")} className="flex w-full items-center gap-1.5 text-left">
                  <div className="flex items-center gap-1">
                    Số phòng
                    {sortField === "so_phong" &&
                      (sortOrder === "asc" ? (
                        <ChevronUp className="w-4 h-4 text-indigo-600" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-indigo-600" />
                      ))}
                  </div>
                </button></th>
                <th className="px-5 py-3.5" scope="col">Hạng phòng</th>
                <th
                  className="px-5 py-3.5 cursor-pointer hover:bg-slate-100 transition-colors"
                   scope="col"
                ><button type="button" onClick={() => handleSort("price")} className="flex w-full items-center gap-1.5 text-left">
                  <div className="flex items-center gap-1">
                    Giá / Đêm
                    {sortField === "price" &&
                      (sortOrder === "asc" ? (
                        <ChevronUp className="w-4 h-4 text-indigo-600" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-indigo-600" />
                      ))}
                  </div>
                </button></th>
                <th className="px-5 py-3.5" scope="col">Sức chứa</th>
                <th
                  className="px-5 py-3.5 cursor-pointer hover:bg-slate-100 transition-colors"
                   scope="col"
                ><button type="button" onClick={() => handleSort("status")} className="flex w-full items-center gap-1.5 text-left">
                  <div className="flex items-center gap-1">
                    Trạng thái
                    {sortField === "status" &&
                      (sortOrder === "asc" ? (
                        <ChevronUp className="w-4 h-4 text-indigo-600" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-indigo-600" />
                      ))}
                  </div>
                </button></th>
                <th className="px-5 py-3.5 text-center" scope="col">Đổi Trạng Thái Nhanh</th>
                <th className="px-5 py-3.5 text-center" scope="col">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={9} className="px-5 py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-500" />
                    Đang tải danh sách phòng...
                  </td>
                </tr>
              ) : roomsLoadError ? (
                <tr>
                  <td colSpan={9} className="px-5 py-12 text-center text-rose-600">
                    <p>{roomsLoadError}</p>
                    <button
                      type="button"
                      onClick={() => void fetchRooms()}
                      className="mt-3 inline-flex items-center gap-2 rounded-lg border border-rose-200 px-3 py-2 text-sm font-semibold hover:bg-rose-50"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Thử tải lại
                    </button>
                  </td>
                </tr>
              ) : sortedRooms.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-12 text-center text-slate-500">
                    Không tìm thấy phòng nào phù hợp với bộ lọc.
                  </td>
                </tr>
              ) : (
                sortedRooms.map((room) => {
                  const price =
                    room.loai_phong?.gia_co_ban_mot_dem !== undefined
                      ? Number(room.loai_phong.gia_co_ban_mot_dem).toLocaleString("vi-VN") +
                        " đ"
                      : "Liên hệ";

                  const capacity = room.loai_phong
                    ? `${room.loai_phong.suc_chua_nguoi_lon} lớn, ${room.loai_phong.suc_chua_tre_em} nhỏ`
                    : "2 người";

                  return (
                    <tr
                      key={room.id_phong}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="px-5 py-4 font-mono text-xs text-slate-500">
                        #{room.id_phong}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-slate-400" />
                          <span className="font-medium text-slate-800">
                            {getHotelName(room.id_khach_san)}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <Bed className="w-4 h-4 text-indigo-600" />
                          <div>
                            <span className="font-bold text-slate-900">
                              {room.so_phong}
                            </span>
                            {room.tang != null && (
                              <span className="ml-1.5 text-xs text-slate-400">
                                (Tầng {room.tang})
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-slate-700 font-medium">
                        {room.loai_phong?.ten_loai_phong || "Chưa phân loại"}
                      </td>
                      <td className="px-5 py-4 font-semibold text-slate-900">
                        {price}
                      </td>
                      <td className="px-5 py-4 text-slate-600 text-xs">
                        <div className="flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          <span>{capacity}</span>
                        </div>
                      </td>
                      <td className="px-5 py-4">{getStatusBadge(room.trang_thai)}</td>

                      {/* Dropdown Đổi trạng thái trực tiếp */}
                      <td className="px-5 py-4 text-center">
                        <select
                          value={room.trang_thai}
                          onChange={(e) =>
                            handleChangeStatus(room, e.target.value as TrangThaiPhong)
                          }
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white" aria-label={`Trạng thái phòng ${room.so_phong}`}
                        >
                          <option value="AVAILABLE" disabled={!ALLOWED_STATUS_TRANSITIONS[room.trang_thai]?.includes("AVAILABLE")}>Trống</option>
                          <option value="OCCUPIED" disabled={!ALLOWED_STATUS_TRANSITIONS[room.trang_thai]?.includes("OCCUPIED")}>Đang ở</option>
                          <option value="MAINTENANCE" disabled={!ALLOWED_STATUS_TRANSITIONS[room.trang_thai]?.includes("MAINTENANCE")}>Bảo trì</option>
                          <option value="INACTIVE" disabled={!ALLOWED_STATUS_TRANSITIONS[room.trang_thai]?.includes("INACTIVE")}>Tạm ngưng</option>
                        </select>
                      </td>

                      {/* Thao tác */}
                      <td className="px-5 py-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleDeleteRoom(room)}
                            disabled={room.trang_thai === "OCCUPIED" || room.trang_thai === "INACTIVE"}
                            title={
                              room.trang_thai === "OCCUPIED"
                                ? "Không thể ngừng khai thác phòng đang có khách"
                                : room.trang_thai === "INACTIVE"
                                  ? "Phòng đã ở trạng thái ngừng khai thác"
                                  : "Ngừng khai thác phòng (INACTIVE)"
                            }
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition disabled:opacity-30 disabled:cursor-not-allowed" aria-label="Ngừng khai thác phòng"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </TableRegion>

        {/* Phân trang */}
        <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <div>
            Hiển thị <span className="font-semibold text-slate-800">{rooms.length}</span> /{" "}
            <span className="font-semibold text-slate-800">{total}</span> phòng vật lý
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              disabled={page <= 1 || isLoading}
              className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition" aria-label="Trang trước"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span>
              Trang <span className="font-semibold text-slate-800">{page}</span> /{" "}
              {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
              disabled={page >= totalPages || isLoading}
              className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition" aria-label="Trang sau"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* MODAL TẠO HÀNG LOẠT PHÒNG VẬT LÝ (Batch Create Rooms) */}
      {isBatchModalOpen && (
        <Dialog feedback={formError} busy={isSubmitting} label="Tạo phòng hàng loạt" onClose={() => setIsBatchModalOpen(false)} className="rounded-2xl  border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Plus className="w-5 h-5 text-indigo-600" />
                Sinh Hàng Loạt Phòng Vật Lý
              </h3>
              <button
                onClick={() => setIsBatchModalOpen(false)}
                className="text-slate-400 hover:text-slate-600" aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBatchCreate} className="space-y-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rooms-field-0">
                  Chọn Khách Sạn *
                </label>
                <select
                  value={batchForm.hotel_id}
                  onChange={(e) =>
                    setBatchForm({ ...batchForm, hotel_id: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" id="rooms-field-0"
                >
                  {hotels.map((h) => (
                    <option key={h.id_khach_san} value={h.id_khach_san}>
                      {h.ten_khach_san}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rooms-field-1">
                  Chọn Hạng Phòng *
                </label>
                <select
                  value={batchForm.type_id}
                  disabled={batchRoomTypes.length === 0}
                  onChange={(e) =>
                    setBatchForm({ ...batchForm, type_id: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" id="rooms-field-1"
                >
                  {batchRoomTypes.length === 0 && (
                    <option value={0}>Khách sạn chưa có hạng phòng</option>
                  )}
                  {batchRoomTypes.map((rt) => (
                    <option key={rt.id_loai_phong} value={rt.id_loai_phong}>
                      {rt.ten_loai_phong} (
                      {Number(rt.gia_co_ban_mot_dem).toLocaleString("vi-VN")} đ)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rooms-field-2">
                    Tiền tố (Prefix)
                  </label>
                  <input
                    type="text"
                    value={batchForm.prefix}
                    onChange={(e) =>
                      setBatchForm({ ...batchForm, prefix: e.target.value })
                    }
                    placeholder="P."
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" id="rooms-field-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rooms-field-3">
                    Tầng (Floor)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={batchForm.tang}
                    onChange={(e) =>
                      setBatchForm({ ...batchForm, tang: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" id="rooms-field-3"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rooms-field-4">
                    Từ số phòng *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={batchForm.from_number}
                    onChange={(e) =>
                      setBatchForm({
                        ...batchForm,
                        from_number: Number(e.target.value),
                      })
                    }
                    placeholder="201"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" id="rooms-field-4"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rooms-field-5">
                    Đến số phòng *
                  </label>
                  <input
                    type="number"
                    required
                    min={batchForm.from_number}
                    value={batchForm.to_number}
                    onChange={(e) =>
                      setBatchForm({
                        ...batchForm,
                        to_number: Number(e.target.value),
                      })
                    }
                    placeholder="210"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" id="rooms-field-5"
                  />
                </div>
              </div>

              <div className="p-3 bg-indigo-50 rounded-xl text-xs text-indigo-700">
                Hệ thống sẽ tạo tự động{" "}
                <strong>
                  {Math.max(0, batchForm.to_number - batchForm.from_number + 1)}
                </strong>{" "}
                phòng: ví dụ từ{" "}
                <strong>
                  {batchForm.prefix}
                  {batchForm.from_number}
                </strong>{" "}
                đến{" "}
                <strong>
                  {batchForm.prefix}
                  {batchForm.to_number}
                </strong>
                .
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setIsBatchModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition"
                >
                  {isSubmitting ? "Đang tạo..." : "Xác Nhận Tạo"}
                </button>
              </div>
            </form>
          </Dialog>
      )}

      {/* MODAL TẠO HẠNG PHÒNG MỚI */}
      {isTypeModalOpen && (
        <Dialog feedback={formError} busy={isSubmitting} label="Thêm hạng phòng" onClose={() => setIsTypeModalOpen(false)} className="rounded-2xl  border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Layers className="w-5 h-5 text-indigo-600" />
                Thêm Mới Hạng Phòng
              </h3>
              <button
                onClick={() => setIsTypeModalOpen(false)}
                className="text-slate-400 hover:text-slate-600" aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRoomType} className="space-y-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rooms-field-6">
                  Thuộc Khách Sạn *
                </label>
                <select
                  value={newTypeForm.hotel_id}
                  onChange={(e) =>
                    setNewTypeForm({
                      ...newTypeForm,
                      hotel_id: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" id="rooms-field-6"
                >
                  {hotels.map((h) => (
                    <option key={h.id_khach_san} value={h.id_khach_san}>
                      {h.ten_khach_san}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rooms-field-7">
                  Tên Hạng Phòng *
                </label>
                <input
                  type="text"
                  required
                  value={newTypeForm.ten_loai_phong}
                  onChange={(e) =>
                    setNewTypeForm({
                      ...newTypeForm,
                      ten_loai_phong: e.target.value,
                    })
                  }
                  placeholder="ví dụ: Grand Suite King Bed"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" id="rooms-field-7"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rooms-field-8">
                    Giá một đêm (VND) *
                  </label>
                  <input
                    type="number"
                    required
                    min={10000}
                    step={10000}
                    value={newTypeForm.gia_co_ban_mot_dem}
                    onChange={(e) =>
                      setNewTypeForm({
                        ...newTypeForm,
                        gia_co_ban_mot_dem: Number(e.target.value),
                      })
                    }
                    placeholder="1500000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" id="rooms-field-8"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rooms-field-9">
                    Diện tích (m²)
                  </label>
                  <input
                    type="number"
                    min={10}
                    value={newTypeForm.dien_tich_m2 ?? ""}
                    onChange={(e) =>
                      setNewTypeForm({
                        ...newTypeForm,
                        dien_tich_m2: e.target.value === "" ? undefined : Number(e.target.value),
                      })
                    }
                    placeholder="35"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" id="rooms-field-9"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rooms-field-10">
                    Người lớn
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={newTypeForm.suc_chua_nguoi_lon}
                    onChange={(e) =>
                      setNewTypeForm({
                        ...newTypeForm,
                        suc_chua_nguoi_lon: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" id="rooms-field-10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rooms-field-11">
                    Trẻ em
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newTypeForm.suc_chua_tre_em}
                    onChange={(e) =>
                      setNewTypeForm({
                        ...newTypeForm,
                        suc_chua_tre_em: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" id="rooms-field-11"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rooms-field-12">
                  Mô tả hạng phòng
                </label>
                <textarea
                  rows={2}
                  value={newTypeForm.mo_ta || ""}
                  onChange={(e) =>
                    setNewTypeForm({ ...newTypeForm, mo_ta: e.target.value })
                  }
                  placeholder="Mô tả tiện ích, hướng nhìn..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" id="rooms-field-12"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setIsTypeModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition"
                >
                  {isSubmitting ? "Đang tạo..." : "Lưu Hạng Phòng"}
                </button>
              </div>
            </form>
          </Dialog>
      )}
    </div>
  );
}
