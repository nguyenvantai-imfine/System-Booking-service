"use client";

import { PageHeader, TableRegion, Dialog } from "@/components/AdminUI";

import { useState, useEffect, useCallback } from "react";
import {
  Search,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Check,
  X,
  Building2,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Loader2,
  MapPin,
  Phone,
  Mail,
  CheckCircle2,
  SlidersHorizontal,
  Pencil,
  ImagePlus,
  Upload,
  Star,
  Clock,
  Sparkles,
  ShieldAlert,
} from "lucide-react";
import { ApiError } from "@repo/api-client";
import { apiClient, getApiErrorMessage, isPartnerRole } from "@/lib/api";
import type {
  KhachSanBrief,
  KhachSanDetail,
  TrangThaiKhachSan,
  CreateHotelInput,
  UpdateHotelInput,
} from "@repo/types";

type SortField =
  | "ten_khach_san"
  | "thanh_pho"
  | "trang_thai"
  | "ngay_tao"
  | "id_khach_san";
type SortOrder = "asc" | "desc";

const PRESET_AMENITIES = [
  "Wi-Fi tốc độ cao",
  "Hồ bơi vô cực",
  "Buffet sáng miễn phí",
  "Bãi đỗ xe miễn phí",
  "Phòng Gym 24/7",
  "Đưa đón sân bay",
  "Spa & Massage",
  "Nhà hàng & Sky Bar",
];

const SAMPLE_HOTEL_PHOTOS = [
  "https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1200&q=80",
];

const CITIES = [
  "Hà Nội",
  "TP. Hồ Chí Minh",
  "Đà Nẵng",
  "Nha Trang",
  "Phú Quốc",
  "Đà Lạt",
  "Vũng Tàu",
  "Hải Phòng",
];

const INITIAL_ADD_FORM = {
  ten_khach_san: "",
  email_khach_san: "",
  sdt_khach_san: "",
  dia_chi: "",
  phuong_xa: "",
  quan_huyen: "",
  thanh_pho: "Đà Nẵng",
  ten_nguoi_lien_he: "",
  sdt_nguoi_lien_he: "",
  mo_ta: "",
  check_in_time: "14:00",
  check_out_time: "12:00",
  cancel_policy_name: "Miễn phí hủy trước 24h",
  cancel_policy_desc: "Hỗ trợ hoàn hủy miễn phí trước thời điểm nhận phòng 24 giờ.",
  trang_thai: "HOAT_DONG" as TrangThaiKhachSan,
};

export default function HotelsPage() {
  // ── States danh sách & bộ lọc ───────────────────────────────────────────────
  const [hotels, setHotels] = useState<KhachSanBrief[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [partnerMode, setPartnerMode] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [cityFilter, setCityFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const [sortField, setSortField] = useState<SortField>("id_khach_san");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [selectedHotels, setSelectedHotels] = useState<Set<number>>(new Set());

  // ── States tương tác & Toast ────────────────────────────────────────────────
  const [actionLoading, setActionLoading] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // ── Modal Thêm khách sạn (đầy đủ thông tin, ảnh, tiện ích, chính sách) ──────
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [submittingAdd, setSubmittingAdd] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formData, setFormData] = useState({ ...INITIAL_ADD_FORM });
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([
    "Wi-Fi tốc độ cao",
    "Buffet sáng miễn phí",
  ]);
  const [customAmenity, setCustomAmenity] = useState("");
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [photoInput, setPhotoInput] = useState("");
  const [uploadingPhotos, setUploadingPhotos] = useState(false);

  // ── Modal Sửa thông tin khách sạn ───────────────────────────────────────────
  const [editingHotel, setEditingHotel] = useState<KhachSanDetail | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const [submittingEdit, setSubmittingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    ten_khach_san: "",
    email_khach_san: "",
    sdt_khach_san: "",
    dia_chi: "",
    phuong_xa: "",
    quan_huyen: "",
    thanh_pho: "Đà Nẵng",
    ten_nguoi_lien_he: "",
    sdt_nguoi_lien_he: "",
  });

  // ── Modal Chi tiết khách sạn ────────────────────────────────────────────────
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<KhachSanDetail | null>(null);

  // ── Modal Xác nhận xóa ──────────────────────────────────────────────────────
  const [deleteConfirm, setDeleteConfirm] = useState<{
    isOpen: boolean;
    hotelId?: number;
    hotelName?: string;
    isBulk?: boolean;
  }>({ isOpen: false });

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const fetchHotels = useCallback(async () => {
    setLoading(true);
    setError(null);
    const partner = isPartnerRole();
    setPartnerMode(partner);
    try {
      setSelectedHotels(new Set());
      if (partner) {
        const firstPage = await apiClient.getMyHotels({ page: 1, page_size: 100 });
        const allItems: KhachSanBrief[] = Array.isArray(firstPage.items) ? [...firstPage.items] : [];
        for (let p = 2; p <= (firstPage.total_pages || 1); p += 1) {
          const nextRes = await apiClient.getMyHotels({ page: p, page_size: 100 });
          if (Array.isArray(nextRes.items)) allItems.push(...nextRes.items);
        }
        const kw = debouncedSearch.trim().toLowerCase();
        const cityNorm = cityFilter.toLowerCase();
        const filtered = allItems.filter((h) => {
          if (statusFilter !== "all" && h.trang_thai !== statusFilter) return false;
          if (
            cityFilter !== "all" &&
            !(h.thanh_pho || h.tinh || "").toLowerCase().includes(cityNorm)
          ) {
            return false;
          }
          if (kw) {
            const hay = `${h.ten_khach_san} ${h.dia_chi || ""} ${h.thanh_pho || ""} ${h.email_khach_san || ""}`.toLowerCase();
            if (!hay.includes(kw)) return false;
          }
          return true;
        });
        setHotels(filtered);
      } else {
        const queryBase = {
          keyword: debouncedSearch || undefined,
          city: cityFilter !== "all" ? cityFilter : undefined,
          trang_thai:
            statusFilter !== "all"
              ? (statusFilter as TrangThaiKhachSan)
              : undefined,
          page_size: 100,
        };
        const firstPage = await apiClient.getHotels({ ...queryBase, page: 1 });
        const allItems: KhachSanBrief[] = Array.isArray(firstPage.items) ? [...firstPage.items] : [];
        for (let p = 2; p <= (firstPage.total_pages || 1); p += 1) {
          const nextRes = await apiClient.getHotels({ ...queryBase, page: p });
          if (Array.isArray(nextRes.items)) allItems.push(...nextRes.items);
        }
        setHotels(allItems);
      }
    } catch (err: unknown) {
      console.error("Lỗi tải danh sách khách sạn:", err);
      setError(
        err instanceof ApiError && err.statusCode >= 500
          ? "Hotel Service đang tạm thời không khả dụng. Vui lòng thử lại sau khi dịch vụ hoạt động."
          : getApiErrorMessage(err, "Không thể tải danh sách khách sạn."),
      );
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, cityFilter, statusFilter]);

  useEffect(() => {
    fetchHotels();
  }, [fetchHotels]);

  const sortedHotels = [...hotels].sort((a, b) => {
    const aValue = a[sortField] ?? "";
    const bValue = b[sortField] ?? "";
    if (aValue < bValue) return sortOrder === "asc" ? -1 : 1;
    if (aValue > bValue) return sortOrder === "asc" ? 1 : -1;
    return 0;
  });

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder("asc");
    }
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedHotels(new Set(sortedHotels.map((h) => h.id_khach_san)));
    } else {
      setSelectedHotels(new Set());
    }
  };

  const handleSelectHotel = (hotelId: number) => {
    const newSelected = new Set(selectedHotels);
    if (newSelected.has(hotelId)) {
      newSelected.delete(hotelId);
    } else {
      newSelected.add(hotelId);
    }
    setSelectedHotels(newSelected);
  };

  const handleChangeStatus = async (id: number, newStatus: TrangThaiKhachSan) => {
    setActionLoading(true);
    try {
      await apiClient.changeHotelStatus(id, newStatus);
      setToast({
        type: "success",
        message: `Đã cập nhật trạng thái khách sạn #${id} sang "${getTrangThaiLabel(newStatus)}" thành công!`,
      });
      await fetchHotels();
      if (selectedDetail?.id_khach_san === id) {
        const refreshed = await apiClient.getHotelById(id);
        setSelectedDetail(refreshed);
      }
    } catch (err: unknown) {
      const msg = getApiErrorMessage(err, "Thao tác thất bại");
      setToast({ type: "error", message: `Lỗi đổi trạng thái: ${msg}` });
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteHotel = async (id: number) => {
    setActionLoading(true);
    try {
      await apiClient.deleteHotel(id);
      setToast({
        type: "success",
        message: `Đã xóa mềm khách sạn #${id} thành công!`,
      });
      setSelectedHotels((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      await fetchHotels();
    } catch (err: unknown) {
      const msg = getApiErrorMessage(err, "Thao tác thất bại");
      setToast({ type: "error", message: `Lỗi xóa khách sạn: ${msg}` });
    } finally {
      setActionLoading(false);
      setDeleteConfirm({ isOpen: false });
    }
  };

  const handleBulkStatusChange = async (newStatus: TrangThaiKhachSan) => {
    if (selectedHotels.size === 0) return;
    setActionLoading(true);
    try {
      const visibleIds = new Set(hotels.map((h) => h.id_khach_san));
      const ids = Array.from(selectedHotels).filter((id) => {
        if (!visibleIds.has(id)) return false;
        if (partnerMode) {
          const h = hotels.find((item) => item.id_khach_san === id);
          if (h?.trang_thai === "CHO_DUYET") return false;
        }
        return true;
      });
      if (ids.length === 0) {
        setToast({
          type: "error",
          message: "Không có khách sạn đủ điều kiện đổi trạng thái (khách sạn chờ duyệt cần Admin xử lý).",
        });
        return;
      }
      const results = await Promise.allSettled(
        ids.map((id) => apiClient.changeHotelStatus(id, newStatus)),
      );
      const okCount = results.filter((r) => r.status === "fulfilled").length;
      const failCount = results.length - okCount;
      setToast({
        type: failCount === 0 ? "success" : "error",
        message:
          failCount === 0
            ? `Đã cập nhật ${okCount} khách sạn sang "${getTrangThaiLabel(newStatus)}" thành công!`
            : `Cập nhật ${okCount}/${results.length} khách sạn thành công (${failCount} lỗi).`,
      });
      setSelectedHotels(new Set());
    } finally {
      await fetchHotels();
      setActionLoading(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedHotels.size === 0) return;
    setActionLoading(true);
    try {
      const visibleIds = new Set(hotels.map((h) => h.id_khach_san));
      const ids = Array.from(selectedHotels).filter((id) => visibleIds.has(id));
      const results = await Promise.allSettled(ids.map((id) => apiClient.deleteHotel(id)));
      const okCount = results.filter((r) => r.status === "fulfilled").length;
      const failCount = results.length - okCount;
      setToast({
        type: failCount === 0 ? "success" : "error",
        message:
          failCount === 0
            ? `Đã xóa mềm ${okCount} khách sạn thành công!`
            : `Xóa mềm ${okCount}/${results.length} khách sạn thành công (${failCount} lỗi).`,
      });
      setSelectedHotels(new Set());
    } finally {
      await fetchHotels();
      setActionLoading(false);
      setDeleteConfirm({ isOpen: false });
    }
  };

  const handleOpenDetail = async (id: number) => {
    setIsDetailModalOpen(true);
    setDetailLoading(true);
    try {
      const detail = await apiClient.getHotelById(id);
      setSelectedDetail(detail);
    } catch (err: unknown) {
      const msg = getApiErrorMessage(err, "Lỗi tải chi tiết");
      setToast({ type: "error", message: `Không thể tải chi tiết: ${msg}` });
      setIsDetailModalOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleOpenEdit = async (id: number) => {
    setEditError(null);
    setEditLoading(true);
    try {
      const detail = await apiClient.getHotelById(id);
      setEditingHotel(detail);
      setEditForm({
        ten_khach_san: detail.ten_khach_san || "",
        email_khach_san: detail.email_khach_san || "",
        sdt_khach_san: detail.sdt_khach_san || "",
        dia_chi: detail.dia_chi || "",
        phuong_xa: detail.phuong_xa || "",
        quan_huyen: detail.quan_huyen || "",
        thanh_pho: detail.thanh_pho || detail.tinh || "Đà Nẵng",
        ten_nguoi_lien_he: detail.ten_nguoi_lien_he || "",
        sdt_nguoi_lien_he: detail.sdt_nguoi_lien_he || "",
      });
    } catch (err: unknown) {
      setToast({
        type: "error",
        message: getApiErrorMessage(err, "Không thể tải thông tin để chỉnh sửa."),
      });
    } finally {
      setEditLoading(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHotel) return;
    setEditError(null);

    if (!editForm.ten_khach_san.trim()) {
      setEditError("Vui lòng nhập Tên khách sạn.");
      return;
    }

    const phoneRegex = /^(\+?[0-9]{6,15})$/;
    if (
      editForm.sdt_khach_san &&
      !phoneRegex.test(editForm.sdt_khach_san.trim().replace(/[\s.-]/g, ""))
    ) {
      setEditError("SĐT khách sạn không hợp lệ (6–15 chữ số).");
      return;
    }
    if (
      editForm.sdt_nguoi_lien_he &&
      !phoneRegex.test(editForm.sdt_nguoi_lien_he.trim().replace(/[\s.-]/g, ""))
    ) {
      setEditError("SĐT người đại diện không hợp lệ (6–15 chữ số).");
      return;
    }

    setSubmittingEdit(true);
    try {
      const payload: UpdateHotelInput = {
        ten_khach_san: editForm.ten_khach_san.trim(),
        email_khach_san: editForm.email_khach_san.trim() || null,
        sdt_khach_san: editForm.sdt_khach_san.trim() || null,
        dia_chi: editForm.dia_chi.trim() || null,
        phuong_xa: editForm.phuong_xa.trim() || null,
        quan_huyen: editForm.quan_huyen.trim() || null,
        thanh_pho: editForm.thanh_pho.trim() || null,
        tinh: editForm.thanh_pho.trim() || null,
        ten_nguoi_lien_he: editForm.ten_nguoi_lien_he.trim() || null,
        sdt_nguoi_lien_he: editForm.sdt_nguoi_lien_he.trim() || null,
      };
      await apiClient.updateHotel(editingHotel.id_khach_san, payload);
      setToast({
        type: "success",
        message: `Đã cập nhật khách sạn "${payload.ten_khach_san}" thành công!`,
      });
      setEditingHotel(null);
      await fetchHotels();
    } catch (err: unknown) {
      setEditError(getApiErrorMessage(err, "Không thể cập nhật khách sạn."));
    } finally {
      setSubmittingEdit(false);
    }
  };

  // ── Helpers cho ảnh & tiện ích trong form Thêm Khách Sạn ───────────────────
  const toggleAmenity = (name: string) => {
    setSelectedAmenities((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name],
    );
  };

  const addCustomAmenity = () => {
    const trimmed = customAmenity.trim();
    if (!trimmed) return;
    if (!selectedAmenities.includes(trimmed)) {
      setSelectedAmenities((prev) => [...prev, trimmed]);
    }
    setCustomAmenity("");
  };

  const addPhotoUrl = () => {
    const url = photoInput.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) {
      setFormError("Đường dẫn ảnh phải bắt đầu bằng http:// hoặc https://");
      return;
    }
    setFormError(null);
    if (!photoUrls.includes(url)) {
      setPhotoUrls((prev) => [...prev, url]);
    }
    setPhotoInput("");
  };

  const setAsPrimaryPhoto = (idx: number) => {
    setPhotoUrls((prev) => {
      if (idx <= 0 || idx >= prev.length) return prev;
      const copy = [...prev];
      const [chosen] = copy.splice(idx, 1);
      return [chosen, ...copy];
    });
  };

  const removePhoto = (idx: number) => {
    setPhotoUrls((prev) => prev.filter((_, i) => i !== idx));
  };

  const handlePhotoFilesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    const invalid = files.find((f) => !f.type.startsWith("image/") || f.size > 5 * 1024 * 1024);
    if (invalid) {
      setFormError(
        !invalid.type.startsWith("image/")
          ? `Tệp "${invalid.name}" không phải hình ảnh hợp lệ.`
          : `Ảnh "${invalid.name}" vượt quá giới hạn 5MB.`,
      );
      return;
    }

    setFormError(null);
    setUploadingPhotos(true);
    try {
      const uploaded = await Promise.all(files.map((file) => apiClient.uploadHotelImage(file)));
      const urls = uploaded.map((u) => u.url);
      setPhotoUrls((prev) => Array.from(new Set([...prev, ...urls])));
    } catch (err: unknown) {
      setFormError(getApiErrorMessage(err, "Tải ảnh từ máy thất bại."));
    } finally {
      setUploadingPhotos(false);
    }
  };

  const openAddModal = () => {
    setFormError(null);
    setFormData({
      ...INITIAL_ADD_FORM,
      trang_thai: partnerMode ? "CHO_DUYET" : "HOAT_DONG",
    });
    setSelectedAmenities(["Wi-Fi tốc độ cao", "Buffet sáng miễn phí"]);
    setCustomAmenity("");
    setPhotoUrls([]);
    setPhotoInput("");
    setIsAddModalOpen(true);
  };

  // ── Xử lý Form Thêm Khách Sạn Mới ──────────────────────────────────────────
  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.ten_khach_san.trim()) {
      setFormError("Vui lòng nhập Tên khách sạn.");
      return;
    }

    const phoneRegex = /^(\+?[0-9]{6,15})$/;
    if (
      formData.sdt_khach_san &&
      !phoneRegex.test(formData.sdt_khach_san.trim().replace(/[\s.-]/g, ""))
    ) {
      setFormError("SĐT khách sạn không hợp lệ (yêu cầu từ 6 đến 15 chữ số).");
      return;
    }
    if (
      formData.sdt_nguoi_lien_he &&
      !phoneRegex.test(formData.sdt_nguoi_lien_he.trim().replace(/[\s.-]/g, ""))
    ) {
      setFormError("SĐT người liên hệ không hợp lệ (yêu cầu từ 6 đến 15 chữ số).");
      return;
    }

    // Nếu người dùng gõ sẵn URL ảnh trong ô nhập mà chưa bấm "Thêm ảnh", tự đưa vào danh sách
    const finalPhotos = [...photoUrls];
    if (photoInput.trim() && /^https?:\/\//i.test(photoInput.trim())) {
      if (!finalPhotos.includes(photoInput.trim())) {
        finalPhotos.push(photoInput.trim());
      }
    }

    const rules: NonNullable<CreateHotelInput["quy_tac"]> = [];
    if (formData.check_in_time.trim() || formData.check_out_time.trim()) {
      rules.push({
        loai_chinh_sach: "CHECK_IN_OUT",
        ten: "Giờ nhận / trả phòng",
        gia_tri_chon: `${formData.check_in_time || "14:00"} / ${formData.check_out_time || "12:00"}`,
        mo_ta: `Nhận phòng từ ${formData.check_in_time || "14:00"} và trả phòng trước ${formData.check_out_time || "12:00"}.`,
      });
    }
    if (formData.cancel_policy_name.trim()) {
      rules.push({
        loai_chinh_sach: "HUY_PHONG",
        ten: formData.cancel_policy_name.trim(),
        gia_tri_chon: "Linh hoạt",
        mo_ta: formData.cancel_policy_desc.trim() || undefined,
      });
    }

    setSubmittingAdd(true);
    try {
      const payload: CreateHotelInput = {
        ten_khach_san: formData.ten_khach_san.trim(),
        email_khach_san: formData.email_khach_san.trim() || undefined,
        sdt_khach_san: formData.sdt_khach_san.trim() || undefined,
        dia_chi: formData.dia_chi.trim() || undefined,
        phuong_xa: formData.phuong_xa.trim() || undefined,
        quan_huyen: formData.quan_huyen.trim() || undefined,
        thanh_pho: formData.thanh_pho.trim() || undefined,
        tinh: formData.thanh_pho.trim() || undefined,
        ten_nguoi_lien_he: formData.ten_nguoi_lien_he.trim() || undefined,
        sdt_nguoi_lien_he: formData.sdt_nguoi_lien_he.trim() || undefined,
        trang_thai: partnerMode ? "CHO_DUYET" : formData.trang_thai,
        thong_tin: formData.mo_ta.trim()
          ? [{ loai_thong_tin: "Giới thiệu chung", noi_dung: formData.mo_ta.trim() }]
          : [],
        hinh_anh: finalPhotos.map((url, idx) => ({
          duong_dan_anh: url,
          loai_anh: idx === 0 ? "ngoai_canh" : "chung",
          la_anh_chinh: idx === 0,
          thu_tu: idx,
        })),
        danh_muc_tien_ich:
          selectedAmenities.length > 0
            ? [
                {
                  ten_danh_muc: "Tiện ích nổi bật",
                  chi_tiet_tien_nghi: selectedAmenities.map((name) => ({
                    ten_tien_ich: name,
                  })),
                },
              ]
            : [],
        quy_tac: rules,
      };

      const created = await apiClient.createHotel(payload);

      setToast({
        type: "success",
        message:
          created.trang_thai === "CHO_DUYET"
            ? `Đã gửi đăng ký khách sạn "${created.ten_khach_san}" ở trạng thái Chờ Admin duyệt!`
            : `Khách sạn "${created.ten_khach_san}" đã được tạo và kích hoạt thành công!`,
      });

      setIsAddModalOpen(false);
      await fetchHotels();
    } catch (err: unknown) {
      const msg = getApiErrorMessage(err, "Lỗi tạo khách sạn");
      setFormError(`Không thể tạo khách sạn: ${msg}`);
    } finally {
      setSubmittingAdd(false);
    }
  };

  const getTrangThaiLabel = (status: TrangThaiKhachSan) => {
    switch (status) {
      case "HOAT_DONG":
        return "Hoạt động";
      case "TAM_DUNG":
        return "Tạm dừng";
      case "CHO_DUYET":
        return "Chờ duyệt";
      case "DA_XOA":
        return "Đã xóa";
      default:
        return status;
    }
  };

  const getStatusBadgeStyle = (status: TrangThaiKhachSan) => {
    switch (status) {
      case "HOAT_DONG":
        return "bg-emerald-50 text-emerald-700 border border-emerald-200/60";
      case "CHO_DUYET":
        return "bg-amber-50 text-amber-700 border border-amber-200/60";
      case "TAM_DUNG":
        return "bg-slate-100 text-slate-700 border border-slate-200";
      case "DA_XOA":
        return "bg-rose-50 text-rose-700 border border-rose-200/60";
      default:
        return "bg-gray-100 text-gray-700";
    }
  };

  const pendingApprovalCount = hotels.filter((h) => h.trang_thai === "CHO_DUYET").length;

  return (
    <div className="admin-page" data-page="Hotels">
      {/* ── Toast Notification ─────────────────────────────────────────────── */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-lg border text-sm font-medium transition-all ${
            toast.type === "success"
              ? "bg-white text-emerald-800 border-emerald-200"
              : "bg-white text-rose-800 border-rose-200"
          }`}
          role="status"
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
          )}
          <span>{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            className="ml-2 text-gray-400 hover:text-gray-600"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ── Header Title & Action ──────────────────────────────────────────── */}
      <PageHeader
        title={partnerMode ? "Khách sạn của tôi" : "Quản lý khách sạn"}
        description={
          partnerMode
            ? "Đăng ký và quản lý các khách sạn thuộc quyền sở hữu của bạn. Khách sạn mới sẽ cần Quản trị viên phê duyệt trước khi hiển thị cho khách đặt phòng."
            : "Theo dõi danh mục, phê duyệt khách sạn chờ duyệt từ Đối tác và quản lý trạng thái hoạt động."
        }
      >
        <button
          onClick={openAddModal}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors shadow-sm shadow-indigo-500/20"
        >
          <Plus className="w-4 h-4" />
          <span>Thêm Khách Sạn</span>
        </button>
      </PageHeader>

      {/* Banner nhắc Admin có khách sạn chờ duyệt */}
      {!partnerMode && pendingApprovalCount > 0 && statusFilter !== "CHO_DUYET" && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-amber-900">
          <div className="flex items-center gap-3 text-sm">
            <Clock className="w-5 h-5 text-amber-600 flex-shrink-0" />
            <span>
              Đang có <strong>{pendingApprovalCount}</strong> khách sạn do Đối tác đăng ký đang ở trạng thái{" "}
              <strong>Chờ duyệt</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter("CHO_DUYET")}
            className="px-3.5 py-1.5 text-xs font-semibold bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition-colors flex-shrink-0"
          >
            Lọc khách sạn chờ duyệt
          </button>
        </div>
      )}

      {/* ── Error Banner ───────────────────────────────────────────────────── */}
      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-rose-800">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
            <p className="text-sm">{error}</p>
          </div>
          <button
            onClick={fetchHotels}
            className="px-3.5 py-1.5 text-xs font-medium bg-rose-600 text-white rounded-lg hover:bg-rose-700 transition-colors flex-shrink-0"
          >
            Thử lại kết nối
          </button>
        </div>
      )}

      {/* ── Filter Bar & Actions ───────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 sm:p-5 space-y-4 admin-toolbar">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Tìm theo tên khách sạn, địa chỉ, người liên hệ..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-gray-50/60 border border-gray-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
              aria-label="Tìm theo tên khách sạn, địa chỉ, người liên hệ..."
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl">
              <MapPin className="w-4 h-4 text-gray-400" />
              <select
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                className="bg-transparent text-sm text-gray-700 font-medium focus:outline-none cursor-pointer"
                aria-label="Tất cả thành phố"
              >
                <option value="all">Tất cả thành phố</option>
                <option value="Hà Nội">Hà Nội</option>
                <option value="Hồ Chí Minh">TP. Hồ Chí Minh</option>
                <option value="Đà Nẵng">Đà Nẵng</option>
                <option value="Nha Trang">Nha Trang</option>
                <option value="Phú Quốc">Phú Quốc</option>
                <option value="Đà Lạt">Đà Lạt</option>
                <option value="Vũng Tàu">Vũng Tàu</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl">
              <SlidersHorizontal className="w-4 h-4 text-gray-400" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-transparent text-sm text-gray-700 font-medium focus:outline-none cursor-pointer"
                aria-label="Tất cả trạng thái"
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="HOAT_DONG">Hoạt động</option>
                <option value="CHO_DUYET">Chờ duyệt</option>
                <option value="TAM_DUNG">Tạm dừng</option>
              </select>
            </div>

            {(searchTerm || cityFilter !== "all" || statusFilter !== "all") && (
              <button
                onClick={() => {
                  setSearchTerm("");
                  setCityFilter("all");
                  setStatusFilter("all");
                }}
                className="px-3 py-2 text-sm text-gray-500 hover:text-gray-800 border border-dashed border-gray-300 rounded-xl hover:bg-gray-50 transition-colors"
              >
                Đặt lại lọc
              </button>
            )}
          </div>
        </div>

        {/* ── Bulk Actions Bar ─────────────────────────────────────────────── */}
        {selectedHotels.size > 0 && (
          <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium text-gray-600">
              Đang chọn:{" "}
              <span className="font-semibold text-indigo-600">{selectedHotels.size}</span>{" "}
              khách sạn
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {!partnerMode && (
                <button
                  onClick={() => handleBulkStatusChange("HOAT_DONG")}
                  disabled={actionLoading}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  Duyệt / Kích hoạt
                </button>
              )}

              <button
                onClick={() => handleBulkStatusChange("TAM_DUNG")}
                disabled={actionLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors disabled:opacity-50"
              >
                <EyeOff className="w-3.5 h-3.5" />
                Tạm dừng / Ẩn
              </button>

              <button
                onClick={() => setDeleteConfirm({ isOpen: true, isBulk: true })}
                disabled={actionLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-100 transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa đã chọn
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Table Data ─────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <TableRegion label="Bảng quản lý khách sạn">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-100 text-xs font-semibold text-gray-600 uppercase tracking-wider">
                <th className="px-4 py-3.5 w-12 text-center" scope="col">
                  <input
                    type="checkbox"
                    checked={
                      sortedHotels.length > 0 && selectedHotels.size === sortedHotels.length
                    }
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    aria-label="Chọn khách sạn"
                  />
                </th>

                <th className="px-4 py-3.5 cursor-pointer hover:text-indigo-600 select-none" scope="col">
                  <button
                    type="button"
                    onClick={() => handleSort("ten_khach_san")}
                    className="flex w-full items-center gap-1.5 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>Khách Sạn</span>
                      {sortField === "ten_khach_san" &&
                        (sortOrder === "asc" ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ))}
                    </div>
                  </button>
                </th>

                <th className="px-4 py-3.5" scope="col">Liên hệ</th>

                <th className="px-4 py-3.5 cursor-pointer hover:text-indigo-600 select-none" scope="col">
                  <button
                    type="button"
                    onClick={() => handleSort("thanh_pho")}
                    className="flex w-full items-center gap-1.5 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>Địa Điểm</span>
                      {sortField === "thanh_pho" &&
                        (sortOrder === "asc" ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ))}
                    </div>
                  </button>
                </th>

                <th className="px-4 py-3.5 cursor-pointer hover:text-indigo-600 select-none" scope="col">
                  <button
                    type="button"
                    onClick={() => handleSort("trang_thai")}
                    className="flex w-full items-center gap-1.5 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>Trạng Thái</span>
                      {sortField === "trang_thai" &&
                        (sortOrder === "asc" ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ))}
                    </div>
                  </button>
                </th>

                <th className="px-4 py-3.5 cursor-pointer hover:text-indigo-600 select-none" scope="col">
                  <button
                    type="button"
                    onClick={() => handleSort("ngay_tao")}
                    className="flex w-full items-center gap-1.5 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>Ngày Tạo</span>
                      {sortField === "ngay_tao" &&
                        (sortOrder === "asc" ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ))}
                    </div>
                  </button>
                </th>

                <th className="px-4 py-3.5 text-right pr-6" scope="col">Hành Động</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100 text-sm">
              {loading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-4 py-4 text-center">
                      <div className="w-4 h-4 bg-gray-200 rounded mx-auto" />
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gray-200 rounded-xl" />
                        <div className="space-y-2">
                          <div className="w-36 h-4 bg-gray-200 rounded" />
                          <div className="w-20 h-3 bg-gray-100 rounded" />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4"><div className="w-28 h-4 bg-gray-200 rounded" /></td>
                    <td className="px-4 py-4"><div className="w-24 h-4 bg-gray-200 rounded" /></td>
                    <td className="px-4 py-4"><div className="w-20 h-6 bg-gray-200 rounded-full" /></td>
                    <td className="px-4 py-4"><div className="w-20 h-4 bg-gray-200 rounded" /></td>
                    <td className="px-4 py-4 text-right pr-6"><div className="w-16 h-8 bg-gray-200 rounded ml-auto" /></td>
                  </tr>
                ))
              ) : sortedHotels.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-16 text-center">
                    <div className="max-w-sm mx-auto flex flex-col items-center">
                      <div className="w-14 h-14 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center mb-4">
                        <Building2 className="w-7 h-7" />
                      </div>
                      <h3 className="text-base font-semibold text-gray-900">
                        Chưa có khách sạn nào
                      </h3>
                      <p className="text-sm text-gray-500 mt-1 mb-5">
                        Không tìm thấy khách sạn phù hợp với tiêu chí lọc, hoặc CSDL chưa có dữ liệu.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                sortedHotels.map((hotel) => {
                  const canApproveOrActivate =
                    hotel.trang_thai !== "HOAT_DONG" &&
                    (!partnerMode || hotel.trang_thai === "TAM_DUNG");

                  return (
                    <tr
                      key={hotel.id_khach_san}
                      className="hover:bg-slate-50/70 transition-colors group"
                    >
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={selectedHotels.has(hotel.id_khach_san)}
                          onChange={() => handleSelectHotel(hotel.id_khach_san)}
                          className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          aria-label="Chọn khách sạn"
                        />
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-indigo-50/80 border border-indigo-100 flex items-center justify-center flex-shrink-0 text-indigo-600 overflow-hidden">
                            {hotel.anh_dai_dien ? (
                              <img
                                src={hotel.anh_dai_dien}
                                alt={hotel.ten_khach_san}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Building2 className="w-5 h-5" />
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-gray-900 group-hover:text-indigo-600 transition-colors">
                              {hotel.ten_khach_san}
                            </div>
                            <div className="text-xs text-gray-400 mt-0.5">
                              ID: #{hotel.id_khach_san} • Partner #{hotel.id_tai_khoan}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="space-y-1 text-xs text-gray-600">
                          {hotel.sdt_khach_san && (
                            <div className="flex items-center gap-1.5">
                              <Phone className="w-3.5 h-3.5 text-gray-400" />
                              <span>{hotel.sdt_khach_san}</span>
                            </div>
                          )}
                          {hotel.email_khach_san && (
                            <div className="flex items-center gap-1.5">
                              <Mail className="w-3.5 h-3.5 text-gray-400" />
                              <span className="truncate max-w-[160px]">
                                {hotel.email_khach_san}
                              </span>
                            </div>
                          )}
                          {!hotel.sdt_khach_san && !hotel.email_khach_san && (
                            <span className="text-gray-400 italic">Chưa có</span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-gray-600">
                        <div className="font-medium text-gray-900 text-xs">
                          {hotel.thanh_pho || hotel.tinh || "Chưa rõ"}
                        </div>
                        <div className="text-xs text-gray-400 truncate max-w-[180px] mt-0.5">
                          {hotel.dia_chi || "Chưa có địa chỉ chi tiết"}
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${getStatusBadgeStyle(
                            hotel.trang_thai,
                          )}`}
                        >
                          {getTrangThaiLabel(hotel.trang_thai)}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-xs text-gray-500 whitespace-nowrap">
                        {new Date(hotel.ngay_tao).toLocaleDateString("vi-VN", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                        })}
                      </td>

                      <td className="px-4 py-3.5 text-right pr-6 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleOpenDetail(hotel.id_khach_san)}
                            className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                            title="Xem chi tiết"
                            aria-label="Xem chi tiết"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          <button
                            onClick={() => handleOpenEdit(hotel.id_khach_san)}
                            disabled={editLoading || actionLoading}
                            className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                            title="Chỉnh sửa thông tin"
                            aria-label="Chỉnh sửa thông tin"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>

                          {canApproveOrActivate && (
                            <button
                              onClick={() =>
                                handleChangeStatus(hotel.id_khach_san, "HOAT_DONG")
                              }
                              disabled={actionLoading}
                              className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                              title="Kích hoạt hoạt động"
                              aria-label="Kích hoạt hoạt động"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          )}

                          {hotel.trang_thai === "HOAT_DONG" && (
                            <button
                              onClick={() =>
                                handleChangeStatus(hotel.id_khach_san, "TAM_DUNG")
                              }
                              disabled={actionLoading}
                              className="p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                              title="Tạm dừng / Ẩn khách sạn"
                              aria-label="Tạm dừng / Ẩn khách sạn"
                            >
                              <EyeOff className="w-4 h-4" />
                            </button>
                          )}

                          <button
                            onClick={() =>
                              setDeleteConfirm({
                                isOpen: true,
                                hotelId: hotel.id_khach_san,
                                hotelName: hotel.ten_khach_san,
                              })
                            }
                            disabled={actionLoading}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Xóa mềm khách sạn"
                            aria-label="Xóa mềm khách sạn"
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
      </div>

      {/* ── Modal Thêm Mới Khách Sạn (Đầy đủ mô tả, ảnh, tiện ích, chính sách) ── */}
      {isAddModalOpen && (
        <Dialog
          label="Thêm khách sạn"
          onClose={() => setIsAddModalOpen(false)}
          className="rounded-2xl max-w-3xl w-full border border-gray-100"
        >
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between sticky top-0 bg-white z-10">
            <div>
              <h3 className="text-lg font-bold text-gray-900">
                {partnerMode ? "Đăng Ký Khách Sạn Mới" : "Thêm Khách Sạn Mới"}
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Nhập đầy đủ thông tin, mô tả, hình ảnh, tiện ích và chính sách vào Hotel Service
              </p>
            </div>
            <button
              onClick={() => setIsAddModalOpen(false)}
              className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100"
              aria-label="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleAddSubmit} className="p-6 space-y-6">
            {partnerMode && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-amber-900 text-xs leading-relaxed">
                <ShieldAlert className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <span>
                  Khách sạn do Đối tác đăng ký sẽ tự động ở trạng thái{" "}
                  <strong>Chờ Admin duyệt (CHO_DUYET)</strong> và chỉ hiển thị trên trang khách hàng sau khi Quản trị viên phê duyệt.
                </span>
              </div>
            )}

            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* 1. Thông tin cơ bản & Địa chỉ */}
            <div className="space-y-3.5">
              <h4 className="text-xs font-bold text-indigo-700 uppercase tracking-wider">
                1. Thông tin cơ bản & Địa chỉ
              </h4>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="hotels-field-0">
                  Tên Khách Sạn <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: LuxeStay Ocean View Đà Nẵng"
                  value={formData.ten_khach_san}
                  onChange={(e) => setFormData({ ...formData, ten_khach_san: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
                  id="hotels-field-0"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="hotels-field-1">
                    Email Khách Sạn
                  </label>
                  <input
                    type="email"
                    placeholder="contact@hotel.com"
                    value={formData.email_khach_san}
                    onChange={(e) => setFormData({ ...formData, email_khach_san: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
                    id="hotels-field-1"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="hotels-field-2">
                    Số Điện Thoại
                  </label>
                  <input
                    type="tel"
                    placeholder="02363888999"
                    value={formData.sdt_khach_san}
                    onChange={(e) => setFormData({ ...formData, sdt_khach_san: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
                    id="hotels-field-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="hotels-field-3">
                    Tỉnh / Thành Phố
                  </label>
                  <select
                    value={formData.thanh_pho}
                    onChange={(e) => setFormData({ ...formData, thanh_pho: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl bg-white outline-none"
                    id="hotels-field-3"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="hotels-field-4">
                    Quận / Huyện
                  </label>
                  <input
                    type="text"
                    placeholder="Ví dụ: Sơn Trà, Hoàn Kiếm..."
                    value={formData.quan_huyen}
                    onChange={(e) => setFormData({ ...formData, quan_huyen: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                    id="hotels-field-4"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="hotels-field-ward">
                    Phường / Xã
                  </label>
                  <input
                    type="text"
                    placeholder="Ví dụ: Phước Mỹ"
                    value={formData.phuong_xa}
                    onChange={(e) => setFormData({ ...formData, phuong_xa: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                    id="hotels-field-ward"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="hotels-field-5">
                  Địa Chỉ Cụ Thể (Số nhà, tên đường)
                </label>
                <input
                  type="text"
                  placeholder="Ví dụ: 120 Võ Nguyên Giáp"
                  value={formData.dia_chi}
                  onChange={(e) => setFormData({ ...formData, dia_chi: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                  id="hotels-field-5"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="hotels-field-6">
                    Người Quản Lý / Đại Diện
                  </label>
                  <input
                    type="text"
                    placeholder="Nguyễn Văn A"
                    value={formData.ten_nguoi_lien_he}
                    onChange={(e) =>
                      setFormData({ ...formData, ten_nguoi_lien_he: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                    id="hotels-field-6"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="hotels-field-7">
                    SĐT Người Quản Lý
                  </label>
                  <input
                    type="tel"
                    placeholder="0905123456"
                    value={formData.sdt_nguoi_lien_he}
                    onChange={(e) =>
                      setFormData({ ...formData, sdt_nguoi_lien_he: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                    id="hotels-field-7"
                  />
                </div>
              </div>

              {!partnerMode && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="hotels-field-status">
                    Trạng thái khởi tạo (Admin)
                  </label>
                  <select
                    id="hotels-field-status"
                    value={formData.trang_thai}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        trang_thai: e.target.value as TrangThaiKhachSan,
                      })
                    }
                    className="w-full sm:w-64 px-3 py-2 text-sm border border-gray-300 rounded-xl bg-white outline-none"
                  >
                    <option value="HOAT_DONG">Hoạt động ngay</option>
                    <option value="CHO_DUYET">Chờ duyệt</option>
                    <option value="TAM_DUNG">Tạm dừng</option>
                  </select>
                </div>
              )}
            </div>

            {/* 2. Mô tả khách sạn */}
            <div className="space-y-2 pt-4 border-t border-gray-100">
              <h4 className="text-xs font-bold text-indigo-700 uppercase tracking-wider">
                2. Giới thiệu & Mô tả khách sạn
              </h4>
              <textarea
                rows={3}
                placeholder="Mô tả vị trí, điểm nổi bật, không gian phòng và dịch vụ của khách sạn..."
                value={formData.mo_ta}
                onChange={(e) => setFormData({ ...formData, mo_ta: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
              />
            </div>

            {/* 3. Hình ảnh khách sạn */}
            <div className="space-y-3 pt-4 border-t border-gray-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-indigo-700 uppercase tracking-wider flex items-center gap-1.5">
                  <ImagePlus className="w-4 h-4" />
                  3. Hình ảnh khách sạn ({photoUrls.length})
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    const next = SAMPLE_HOTEL_PHOTOS.find((u) => !photoUrls.includes(u));
                    if (next) setPhotoUrls((prev) => [...prev, next]);
                  }}
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  + Thêm ảnh mẫu nhanh
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 p-3 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40">
                <label
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl cursor-pointer shadow-xs transition-colors ${
                    uploadingPhotos ? "opacity-60 pointer-events-none" : ""
                  }`}
                >
                  {uploadingPhotos ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>{uploadingPhotos ? "Đang tải ảnh lên..." : "Tải ảnh từ máy"}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    multiple
                    onChange={handlePhotoFilesUpload}
                    disabled={uploadingPhotos}
                    className="hidden"
                  />
                </label>
                <span className="text-[11px] text-gray-500">
                  Chọn 1 hoặc nhiều ảnh (JPG, PNG, WebP, GIF · tối đa 5MB/ảnh)
                </span>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={photoInput}
                  onChange={(e) => setPhotoInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addPhotoUrl();
                    }
                  }}
                  placeholder="Hoặc dán đường dẫn ảnh (https://...)"
                  className="flex-1 px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                />
                <button
                  type="button"
                  onClick={addPhotoUrl}
                  className="px-4 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl"
                >
                  Thêm ảnh
                </button>
              </div>

              {photoUrls.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {photoUrls.map((url, idx) => (
                    <div
                      key={url}
                      className="relative rounded-xl overflow-hidden border border-gray-200 bg-gray-50 group"
                    >
                      <img src={url} alt={`Ảnh ${idx + 1}`} className="w-full h-24 object-cover" />
                      <div className="absolute top-1.5 left-1.5">
                        {idx === 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-bold">
                            <Star className="w-3 h-3 fill-current" />
                            Ảnh chính
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setAsPrimaryPhoto(idx)}
                            className="px-2 py-0.5 rounded-md bg-black/60 text-white text-[10px] font-semibold hover:bg-indigo-600"
                          >
                            Đặt làm ảnh chính
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => removePhoto(idx)}
                        aria-label="Xóa ảnh"
                        className="absolute top-1.5 right-1.5 p-1 rounded-md bg-black/60 text-white hover:bg-rose-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 4. Tiện ích khách sạn */}
            <div className="space-y-3 pt-4 border-t border-gray-100">
              <h4 className="text-xs font-bold text-indigo-700 uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                4. Tiện ích nổi bật ({selectedAmenities.length})
              </h4>

              <div className="flex flex-wrap gap-2">
                {Array.from(new Set([...PRESET_AMENITIES, ...selectedAmenities])).map((item) => {
                  const active = selectedAmenities.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleAmenity(item)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? "bg-indigo-50 border-indigo-400 text-indigo-800"
                          : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
                      }`}
                    >
                      {active ? "✓ " : "+ "}
                      {item}
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={customAmenity}
                  onChange={(e) => setCustomAmenity(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomAmenity();
                    }
                  }}
                  placeholder="Nhập thêm tiện ích khác (VD: Bãi biển riêng)..."
                  className="flex-1 px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                />
                <button
                  type="button"
                  onClick={addCustomAmenity}
                  className="px-4 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl"
                >
                  Thêm
                </button>
              </div>
            </div>

            {/* 5. Chính sách nhận / trả & hủy phòng */}
            <div className="space-y-3 pt-4 border-t border-gray-100">
              <h4 className="text-xs font-bold text-indigo-700 uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="w-4 h-4" />
                5. Chính sách khách sạn
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Giờ nhận phòng (Check-in)
                  </label>
                  <input
                    type="text"
                    value={formData.check_in_time}
                    onChange={(e) => setFormData({ ...formData, check_in_time: e.target.value })}
                    placeholder="14:00"
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Giờ trả phòng (Check-out)
                  </label>
                  <input
                    type="text"
                    value={formData.check_out_time}
                    onChange={(e) => setFormData({ ...formData, check_out_time: e.target.value })}
                    placeholder="12:00"
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Chính sách hủy phòng
                  </label>
                  <input
                    type="text"
                    value={formData.cancel_policy_name}
                    onChange={(e) =>
                      setFormData({ ...formData, cancel_policy_name: e.target.value })
                    }
                    placeholder="Miễn phí hủy trước 24h"
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Mô tả chính sách hủy
                  </label>
                  <input
                    type="text"
                    value={formData.cancel_policy_desc}
                    onChange={(e) =>
                      setFormData({ ...formData, cancel_policy_desc: e.target.value })
                    }
                    placeholder="Hỗ trợ hoàn hủy trước ngày nhận phòng 24 giờ."
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Submit Actions */}
            <div className="pt-4 flex items-center justify-end gap-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                disabled={submittingAdd}
                className="px-4 py-2.5 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors"
              >
                Hủy Bỏ
              </button>

              <button
                type="submit"
                disabled={submittingAdd || uploadingPhotos}
                className="flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors shadow-sm disabled:opacity-50"
              >
                {submittingAdd && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {submittingAdd
                    ? "Đang Lưu..."
                    : partnerMode
                      ? "Gửi Yêu Cầu Duyệt Khách Sạn"
                      : "Thêm Khách Sạn"}
                </span>
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {/* ── Modal Chỉnh Sửa Thông Tin Khách Sạn ────────────────────────────── */}
      {editingHotel && (
        <Dialog
          label="Chỉnh sửa khách sạn"
          onClose={() => setEditingHotel(null)}
          className="rounded-2xl max-w-xl w-full border border-gray-100"
        >
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between sticky top-0 bg-white z-10">
            <div>
              <h3 className="text-lg font-bold text-gray-900">
                Chỉnh Sửa Khách Sạn #{editingHotel.id_khach_san}
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Cập nhật trực tiếp thông tin khách sạn qua Hotel Service
              </p>
            </div>
            <button
              onClick={() => setEditingHotel(null)}
              className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100"
              aria-label="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleEditSubmit} className="p-6 space-y-4">
            {editError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Tên Khách Sạn <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={editForm.ten_khach_san}
                onChange={(e) => setEditForm({ ...editForm, ten_khach_san: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Email</label>
                <input
                  type="email"
                  value={editForm.email_khach_san}
                  onChange={(e) =>
                    setEditForm({ ...editForm, email_khach_san: e.target.value })
                  }
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Số Điện Thoại
                </label>
                <input
                  type="tel"
                  value={editForm.sdt_khach_san}
                  onChange={(e) =>
                    setEditForm({ ...editForm, sdt_khach_san: e.target.value })
                  }
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Thành Phố
                </label>
                <input
                  type="text"
                  value={editForm.thanh_pho}
                  onChange={(e) => setEditForm({ ...editForm, thanh_pho: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Quận / Huyện
                </label>
                <input
                  type="text"
                  value={editForm.quan_huyen}
                  onChange={(e) => setEditForm({ ...editForm, quan_huyen: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Phường / Xã
                </label>
                <input
                  type="text"
                  value={editForm.phuong_xa}
                  onChange={(e) => setEditForm({ ...editForm, phuong_xa: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Địa Chỉ Cụ Thể
              </label>
              <input
                type="text"
                value={editForm.dia_chi}
                onChange={(e) => setEditForm({ ...editForm, dia_chi: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Người Quản Lý / Đại Diện
                </label>
                <input
                  type="text"
                  value={editForm.ten_nguoi_lien_he}
                  onChange={(e) =>
                    setEditForm({ ...editForm, ten_nguoi_lien_he: e.target.value })
                  }
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  SĐT Người Quản Lý
                </label>
                <input
                  type="tel"
                  value={editForm.sdt_nguoi_lien_he}
                  onChange={(e) =>
                    setEditForm({ ...editForm, sdt_nguoi_lien_he: e.target.value })
                  }
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-xl outline-none"
                />
              </div>
            </div>

            <div className="pt-4 flex items-center justify-end gap-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setEditingHotel(null)}
                disabled={submittingEdit}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submittingEdit}
                className="flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl disabled:opacity-50"
              >
                {submittingEdit && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{submittingEdit ? "Đang lưu..." : "Lưu thay đổi"}</span>
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {/* ── Modal Xem Chi Tiết Khách Sạn ───────────────────────────────────── */}
      {isDetailModalOpen && (
        <Dialog
          label="Chi tiết khách sạn"
          onClose={() => setIsDetailModalOpen(false)}
          className="rounded-2xl max-w-2xl w-full border border-gray-100"
        >
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between sticky top-0 bg-white z-10">
            <div>
              <h3 className="text-lg font-bold text-gray-900">Chi Tiết Khách Sạn</h3>
              <p className="text-xs text-gray-500">
                Mã định danh ID: #{selectedDetail?.id_khach_san}
              </p>
            </div>
            <button
              onClick={() => setIsDetailModalOpen(false)}
              className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100"
              aria-label="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {detailLoading ? (
            <div className="p-12 text-center flex flex-col items-center">
              <Loader2 className="w-8 h-8 text-indigo-600 animate-spin mb-3" />
              <p className="text-sm text-gray-500">Đang nạp dữ liệu chi tiết...</p>
            </div>
          ) : selectedDetail ? (
            <div className="p-6 space-y-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-bold text-gray-900">
                    {selectedDetail.ten_khach_san}
                  </h2>
                  <span
                    className={`inline-flex px-3 py-1 rounded-full text-xs font-semibold ${getStatusBadgeStyle(
                      selectedDetail.trang_thai,
                    )}`}
                  >
                    {getTrangThaiLabel(selectedDetail.trang_thai)}
                  </span>
                </div>
                <p className="text-sm text-gray-500 mt-1 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-gray-400" />
                  <span>
                    {[
                      selectedDetail.dia_chi,
                      selectedDetail.phuong_xa,
                      selectedDetail.quan_huyen,
                      selectedDetail.thanh_pho || selectedDetail.tinh,
                    ]
                      .filter(Boolean)
                      .join(", ") || "Chưa có địa chỉ"}
                  </span>
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-gray-50 rounded-xl text-sm">
                <div>
                  <span className="text-xs text-gray-400 block">Số Điện Thoại</span>
                  <span className="font-medium text-gray-900">
                    {selectedDetail.sdt_khach_san || "Chưa cập nhật"}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-gray-400 block">Email</span>
                  <span className="font-medium text-gray-900">
                    {selectedDetail.email_khach_san || "Chưa cập nhật"}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-gray-400 block">Người Quản Lý</span>
                  <span className="font-medium text-gray-900">
                    {selectedDetail.ten_nguoi_lien_he || "Chưa cập nhật"} (
                    {selectedDetail.sdt_nguoi_lien_he || "N/A"})
                  </span>
                </div>
                <div>
                  <span className="text-xs text-gray-400 block">Ngày Tạo</span>
                  <span className="font-medium text-gray-900">
                    {new Date(selectedDetail.ngay_tao).toLocaleString("vi-VN")}
                  </span>
                </div>
              </div>

              {/* Mô tả */}
              {selectedDetail.thong_tin?.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">
                    Giới thiệu khách sạn
                  </h4>
                  <div className="space-y-2 text-sm text-gray-600 bg-gray-50 p-3.5 rounded-xl">
                    {selectedDetail.thong_tin.map((tt) => (
                      <p key={tt.id_thong_tin}>{tt.noi_dung}</p>
                    ))}
                  </div>
                </div>
              )}

              {/* Tiện nghi chi tiết */}
              <div>
                <h4 className="text-xs font-semibold text-gray-700 uppercase tracking-wider mb-2">
                  Tiện Nghi
                </h4>
                {selectedDetail.danh_muc_tien_ich?.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {selectedDetail.danh_muc_tien_ich.flatMap((dm) =>
                      dm.chi_tiet_tien_nghi?.length > 0
                        ? dm.chi_tiet_tien_nghi.map((ct) => (
                            <span
                              key={ct.id_tien_nghi}
                              className="px-3 py-1 bg-indigo-50 text-indigo-700 rounded-lg text-xs font-medium"
                            >
                              {ct.ten_tien_ich}
                            </span>
                          ))
                        : [
                            <span
                              key={dm.id_danh_muc}
                              className="px-3 py-1 bg-indigo-50 text-indigo-700 rounded-lg text-xs font-medium"
                            >
                              {dm.ten_danh_muc}
                            </span>,
                          ],
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 italic">Chưa có tiện nghi được thêm.</p>
                )}
              </div>

              {/* Chính sách */}
              {selectedDetail.quy_tac?.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-gray-700 uppercase tracking-wider mb-2">
                    Chính sách ({selectedDetail.quy_tac.length})
                  </h4>
                  <div className="space-y-2">
                    {selectedDetail.quy_tac.map((qt) => (
                      <div
                        key={qt.id_quy_tac}
                        className="p-3 bg-gray-50 rounded-xl text-xs space-y-0.5"
                      >
                        <div className="font-semibold text-gray-900">
                          {qt.ten}
                          {qt.gia_tri_chon ? ` — ${qt.gia_tri_chon}` : ""}
                        </div>
                        {qt.mo_ta && <p className="text-gray-600">{qt.mo_ta}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Hình ảnh */}
              <div>
                <h4 className="text-xs font-semibold text-gray-700 uppercase tracking-wider mb-2">
                  Hình Ảnh ({selectedDetail.hinh_anh?.length || 0})
                </h4>
                {selectedDetail.hinh_anh?.length > 0 ? (
                  <div className="grid grid-cols-3 gap-2">
                    {selectedDetail.hinh_anh.map((anh) => (
                      <img
                        key={anh.id_hinh_anh}
                        src={anh.duong_dan_anh}
                        alt="Khách sạn"
                        className="w-full h-24 object-cover rounded-xl border border-gray-200"
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 italic">
                    Chưa có hình ảnh nào được tải lên.
                  </p>
                )}
              </div>
            </div>
          ) : null}

          <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-end gap-2.5">
            {!partnerMode && selectedDetail?.trang_thai === "CHO_DUYET" && (
              <button
                type="button"
                disabled={actionLoading}
                onClick={() =>
                  handleChangeStatus(selectedDetail.id_khach_san, "HOAT_DONG")
                }
                className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                Phê duyệt hoạt động
              </button>
            )}
            <button
              onClick={() => setIsDetailModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors"
            >
              Đóng
            </button>
          </div>
        </Dialog>
      )}

      {/* ── Modal Xác Nhận Xóa Mềm ─────────────────────────────────────────── */}
      {deleteConfirm.isOpen && (
        <Dialog
          label="Xác nhận xóa khách sạn"
          onClose={() => setDeleteConfirm({ isOpen: false })}
          className="rounded-2xl shadow-xl max-w-md w-full p-6 text-center border border-gray-100"
        >
          <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Trash2 className="w-6 h-6" />
          </div>

          <h3 className="text-lg font-bold text-gray-900">
            {deleteConfirm.isBulk
              ? "Xác nhận xóa các khách sạn đã chọn?"
              : "Xác nhận xóa khách sạn?"}
          </h3>

          <p className="text-sm text-gray-500 mt-2 mb-6">
            {deleteConfirm.isBulk
              ? `Hành động này sẽ xóa mềm ${selectedHotels.size} khách sạn đã chọn khỏi danh sách khả dụng.`
              : `Hành động này sẽ xóa mềm khách sạn "${deleteConfirm.hotelName}" (ID: #${deleteConfirm.hotelId}) khỏi danh sách hiển thị.`}
          </p>

          <div className="flex items-center justify-center gap-3">
            <button
              onClick={() => setDeleteConfirm({ isOpen: false })}
              disabled={actionLoading}
              className="px-4 py-2.5 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors"
            >
              Hủy bỏ
            </button>

            <button
              onClick={() => {
                if (deleteConfirm.isBulk) {
                  handleBulkDelete();
                } else if (deleteConfirm.hotelId) {
                  handleDeleteHotel(deleteConfirm.hotelId);
                }
              }}
              disabled={actionLoading}
              className="flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors shadow-sm disabled:opacity-50"
            >
              {actionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{actionLoading ? "Đang xóa..." : "Xác nhận xóa"}</span>
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
