"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Building2,
  Bed,
  Calendar,
  DollarSign,
  RefreshCw,
  Info,
  Activity,
  ArrowRight,
  Layers,
  CheckCircle2,
  Bell,
} from "lucide-react";
import { PageHeader } from "@/components/AdminUI";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import type { KhachSanBrief } from "@repo/types";
import { apiClient, GATEWAY_API_BASE_URL, getStoredAuthUser, isPartnerRole } from "@/lib/api";

const formatVND = (amount: number) => {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(amount);
};

const SERVICE_LABELS: Record<string, string> = {
  "hotel-service": "Hotel Service",
  "user-service": "User Service",
  "room-service": "Room Service",
  "booking-service": "Booking Service",
  "payment-service": "Payment Service",
  "notification-service": "Notification Service",
};

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  CONFIRMED: {
    label: "Đã xác nhận",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  PENDING_PAYMENT: {
    label: "Chờ thanh toán",
    className: "bg-amber-50 text-amber-700 border-amber-200",
  },
  COMPLETED: {
    label: "Hoàn thành",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  CANCELLED: {
    label: "Đã hủy",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
  REFUNDED: {
    label: "Đã hoàn tiền",
    className: "bg-purple-50 text-purple-700 border-purple-200",
  },
};

const HOTEL_STATUS_BADGE: Record<string, { label: string; className: string }> = {
  HOAT_DONG: {
    label: "Hoạt động",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  CHO_DUYET: {
    label: "Chờ duyệt",
    className: "bg-amber-50 text-amber-700 border-amber-200",
  },
  TAM_DUNG: {
    label: "Tạm dừng",
    className: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

export default function AdminDashboardPage() {
  const [partnerMode, setPartnerMode] = useState(false);
  const [partnerName, setPartnerName] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>("");
  const [unavailableServices, setUnavailableServices] = useState<string[]>([]);
  const [usersIncomplete, setUsersIncomplete] = useState(false);
  const [bookingStatusesIncomplete, setBookingStatusesIncomplete] = useState(false);
  const [serviceHealth, setServiceHealth] = useState<Record<string, string> | null>(null);
  const [recentBookings, setRecentBookings] = useState<any[]>([]);
  const [hotelNameMap, setHotelNameMap] = useState<Record<number, string>>({});

  // Partner-scoped state
  const [partnerHotels, setPartnerHotels] = useState<KhachSanBrief[]>([]);
  const [partnerStats, setPartnerStats] = useState({
    totalHotels: 0,
    activeHotels: 0,
    totalRoomTypes: 0,
    totalRooms: 0,
    availableRooms: 0,
    occupiedRooms: 0,
    maintenanceRooms: 0,
    inactiveRooms: 0,
    unreadNotifications: 0,
  });

  // Admin-scoped state
  const [statsData, setStatsData] = useState({
    totalUsers: 0,
    totalCustomers: 0,
    totalPartners: 0,
    totalAdmins: 0,
    totalHotels: 0,
    totalRooms: 0,
    totalBookings: 0,
    pendingBookings: 0,
    confirmedBookings: 0,
    completedBookings: 0,
    cancelledBookings: 0,
    refundedBookings: 0,
    totalRevenue: 0,
    todayRevenue: 0,
    monthRevenue: null as number | null,
  });

  const [bookingStatusChart, setBookingStatusChart] = useState<any[]>([]);

  const fetchDashboardData = useCallback(async () => {
    setIsLoading(true);
    setUnavailableServices([]);
    setBookingStatusesIncomplete(false);
    setUsersIncomplete(false);
    const failedServices: string[] = [];

    const isPartner = isPartnerRole();
    setPartnerMode(isPartner);
    const storedUser = getStoredAuthUser();
    setPartnerName(
      storedUser?.ho_va_ten ||
        storedUser?.profile?.ho_va_ten ||
        storedUser?.nguoi_dung?.ho_va_ten ||
        storedUser?.ten_dang_nhap ||
        "Đối tác",
    );

    try {
      if (isPartner) {
        // Partner Overview: only call Partner-owned Hotel, Room & Notification APIs
        let ownedHotels: KhachSanBrief[] = [];
        try {
          const res = await apiClient.getMyHotels({ page: 1, page_size: 100 });
          ownedHotels = Array.isArray(res.items) ? res.items : [];
        } catch (e) {
          console.warn("Không thể tải khách sạn của đối tác:", e);
          failedServices.push("Hotel");
        }
        setPartnerHotels(ownedHotels);

        let totalRoomTypes = 0;
        let totalRooms = 0;
        let availableRooms = 0;
        let occupiedRooms = 0;
        let maintenanceRooms = 0;
        let inactiveRooms = 0;

        if (ownedHotels.length > 0) {
          try {
            const [typesList, roomsList] = await Promise.all([
              Promise.all(
                ownedHotels.map((h) => apiClient.getRoomTypesByHotel(h.id_khach_san)),
              ),
              Promise.all(
                ownedHotels.map((h) =>
                  apiClient.getRoomsByHotelId(h.id_khach_san, { page: 1, page_size: 100 }),
                ),
              ),
            ]);
            totalRoomTypes = typesList.reduce(
              (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
              0,
            );
            const allOwnedRooms = roomsList.flatMap((r) =>
              Array.isArray(r.items) ? r.items : [],
            );
            totalRooms = roomsList.reduce(
              (sum, r) => sum + (typeof r.total === "number" ? r.total : Array.isArray(r.items) ? r.items.length : 0),
              0,
            );
            availableRooms = allOwnedRooms.filter((r) => r.trang_thai === "AVAILABLE").length;
            occupiedRooms = allOwnedRooms.filter((r) => r.trang_thai === "OCCUPIED").length;
            maintenanceRooms = allOwnedRooms.filter(
              (r) => r.trang_thai === "MAINTENANCE",
            ).length;
            inactiveRooms = allOwnedRooms.filter((r) => r.trang_thai === "INACTIVE").length;
          } catch (e) {
            console.warn("Không thể tải phòng của đối tác:", e);
            failedServices.push("Room");
          }
        }

        let unreadNotifications = 0;
        try {
          const notifRes = await apiClient.getNotifications({ page: 1, page_size: 30 });
          unreadNotifications = (notifRes.items || []).filter((n) => !n.is_read).length;
        } catch {
          failedServices.push("Notification");
        }

        setUnavailableServices(failedServices);
        setPartnerStats({
          totalHotels: ownedHotels.length,
          activeHotels: ownedHotels.filter((h) => h.trang_thai === "HOAT_DONG").length,
          totalRoomTypes,
          totalRooms,
          availableRooms,
          occupiedRooms,
          maintenanceRooms,
          inactiveRooms,
          unreadNotifications,
        });
        setLastUpdated(new Date().toLocaleTimeString("vi-VN"));
        return;
      }

      // Admin Overview
      const gatewayHealthUrl = `${GATEWAY_API_BASE_URL.replace(/\/api\/v1\/?$/, "")}/health`;
      fetch(gatewayHealthUrl)
        .then((res) => res.json())
        .then((data) => {
          if (data && typeof data.services === "object") {
            setServiceHealth(data.services);
          }
        })
        .catch(() => setServiceHealth(null));

      // 1. User Service
      let usersList: any[] = [];
      let totalUsers = 0;
      let totalCustomers = 0;
      let totalPartners = 0;
      let totalAdmins = 0;

      try {
        const usersRes = await apiClient.getAdminUsers({ page: 1, page_size: 100 });
        usersList = usersRes.items || [];
        totalUsers = usersRes.total || usersList.length;
        setUsersIncomplete(totalUsers > usersList.length);
        totalCustomers = usersList.filter((u: any) => u.vai_tro === "CUSTOMER").length;
        totalPartners = usersList.filter((u: any) => u.vai_tro === "PARTNER").length;
        totalAdmins = usersList.filter((u: any) => u.vai_tro === "ADMIN").length;
      } catch (e) {
        console.warn("Không thể tải người dùng:", e);
        failedServices.push("User");
      }

      // 2. Hotel Service
      let totalHotels = 0;
      const hotelsById: Record<number, string> = {};
      try {
        const hotelsRes = await apiClient.getHotels({ page: 1, page_size: 50 });
        totalHotels = hotelsRes.total ?? hotelsRes.items.length;
        (hotelsRes.items || []).forEach((h: any) => {
          hotelsById[h.id_khach_san] = h.ten_khach_san;
        });
      } catch (e) {
        console.warn("Không thể tải khách sạn:", e);
        failedServices.push("Hotel");
      }
      setHotelNameMap(hotelsById);

      // 3. Room Service
      let totalRooms = 0;
      try {
        const roomsRes = await apiClient.getRooms({ page: 1, page_size: 100 });
        totalRooms = roomsRes.total || (roomsRes.items || []).length;
      } catch (e) {
        console.warn("Không thể tải phòng:", e);
        failedServices.push("Room");
      }

      // 4. Booking Service
      let totalBookings = 0;
      let pendingBookings = 0;
      let confirmedBookings = 0;
      let completedBookings = 0;
      let cancelledBookings = 0;
      let refundedBookings = 0;
      let bookingsList: any[] = [];

      try {
        const bookingsRes = await apiClient.getBookings({ page: 1, page_size: 100 });
        bookingsList = bookingsRes.items || [];
        totalBookings = bookingsRes.total ?? bookingsList.length;
        if (totalBookings > bookingsList.length) {
          setBookingStatusesIncomplete(true);
        }

        pendingBookings = bookingsList.filter(
          (b: any) => b.trang_thai === "PENDING_PAYMENT",
        ).length;
        confirmedBookings = bookingsList.filter(
          (b: any) => b.trang_thai === "CONFIRMED",
        ).length;
        completedBookings = bookingsList.filter(
          (b: any) => b.trang_thai === "COMPLETED",
        ).length;
        cancelledBookings = bookingsList.filter(
          (b: any) => b.trang_thai === "CANCELLED",
        ).length;
        refundedBookings = bookingsList.filter(
          (b: any) => b.trang_thai === "REFUNDED",
        ).length;
      } catch (e) {
        console.warn("Không thể tải đơn đặt:", e);
        failedServices.push("Booking");
      }
      setRecentBookings(bookingsList.slice(0, 5));

      // 5. Payment Service
      let totalRevenue = 0;
      let todayRevenue = 0;
      const monthRevenue: number | null = null;

      try {
        const paymentStats: any = await apiClient.getPaymentStats();
        totalRevenue =
          paymentStats.total_revenue || paymentStats.tong_doanh_thu || 0;
        todayRevenue =
          paymentStats.today_revenue ?? paymentStats.doanh_thu_hom_nay ?? 0;
      } catch (e) {
        console.warn("Không thể tải doanh thu:", e);
        failedServices.push("Payment");
      }

      setUnavailableServices(failedServices);

      setStatsData({
        totalUsers,
        totalCustomers,
        totalPartners,
        totalAdmins,
        totalHotels,
        totalRooms,
        totalBookings,
        pendingBookings,
        confirmedBookings,
        completedBookings,
        cancelledBookings,
        refundedBookings,
        totalRevenue,
        todayRevenue,
        monthRevenue,
      });

      const statusChart = [
        { name: "Đã xác nhận", value: confirmedBookings },
        { name: "Chờ thanh toán", value: pendingBookings },
        { name: "Đã hoàn thành", value: completedBookings },
        { name: "Đã hủy", value: cancelledBookings },
        { name: "Đã hoàn tiền", value: refundedBookings },
      ].filter((item) => item.value > 0);
      setBookingStatusChart(statusChart);

      setLastUpdated(new Date().toLocaleTimeString("vi-VN"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const display = (value: string | number, source: string) =>
    isLoading
      ? "…"
      : unavailableServices.includes(source)
        ? "—"
        : typeof value === "number"
          ? value.toLocaleString("vi-VN")
          : value;

  if (partnerMode) {
    const partnerCards = [
      {
        title: "Khách sạn của tôi",
        value: partnerStats.totalHotels,
        icon: Building2,
        source: "Hotel",
        href: "/Hotels",
      },
      {
        title: "Hạng phòng",
        value: partnerStats.totalRoomTypes,
        icon: Layers,
        source: "Room",
        href: "/Rooms",
      },
      {
        title: "Tổng phòng vật lý",
        value: partnerStats.totalRooms,
        icon: Bed,
        source: "Room",
        href: "/Rooms",
      },
      {
        title: "Phòng đang trống",
        value: partnerStats.availableRooms,
        icon: CheckCircle2,
        source: "Room",
        href: "/Rooms",
      },
    ];

    return (
      <div className="admin-page" data-page="Overview">
        <PageHeader
          title={`Xin chào, ${partnerName}`}
          description="Cổng Đối tác Khách sạn — theo dõi khách sạn, hạng phòng và tình trạng phòng thuộc quyền sở hữu của bạn."
        >
          <button
            onClick={fetchDashboardData}
            disabled={isLoading}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw size={16} className={isLoading ? "animate-spin" : ""} />
            Làm mới dữ liệu
          </button>
        </PageHeader>

        {unavailableServices.length > 0 && (
          <p role="alert" className="admin-form-error">
            Không tải được dữ liệu từ: {unavailableServices.join(", ")}.
          </p>
        )}

        <section className="admin-kpi-grid" aria-label="Chỉ số đối tác">
          {partnerCards.map((card) => (
            <Link
              href={card.href}
              className="admin-kpi block hover:border-indigo-300 transition-colors"
              key={card.title}
            >
              <div>
                <p>{card.title}</p>
                <card.icon size={19} aria-hidden="true" />
              </div>
              <strong>{display(card.value, card.source)}</strong>
            </Link>
          ))}
        </section>

        <div className="admin-overview-grid">
          {/* Partner's Hotels List */}
          <section className="admin-summary">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2>Khách sạn thuộc quyền quản lý</h2>
                <p>Chỉ hiển thị các khách sạn do tài khoản Đối tác của bạn sở hữu.</p>
              </div>
              <Link
                href="/Hotels"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline shrink-0"
              >
                Quản lý
                <ArrowRight size={15} />
              </Link>
            </div>
            {isLoading ? (
              <p className="py-8 text-sm text-slate-500">Đang tải danh sách khách sạn…</p>
            ) : partnerHotels.length === 0 ? (
              <p className="py-8 text-sm text-slate-500">
                Bạn chưa có khách sạn nào. Hãy vào mục <strong>Khách sạn của tôi</strong> để tạo khách sạn mới.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {partnerHotels.map((h) => {
                  const badge = HOTEL_STATUS_BADGE[h.trang_thai] || {
                    label: h.trang_thai,
                    className: "bg-slate-100 text-slate-700 border-slate-200",
                  };
                  return (
                    <div
                      key={h.id_khach_san}
                      className="py-3 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {h.ten_khach_san}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {[h.dia_chi, h.thanh_pho].filter(Boolean).join(", ") || "Việt Nam"}
                        </p>
                      </div>
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Room Status Breakdown + Notifications */}
          <div className="space-y-6">
            <section className="admin-summary">
              <h2>Tình trạng phòng của bạn</h2>
              <p>Phân bổ theo trạng thái vận hành của phòng vật lý.</p>
              <div className="admin-stat-line">
                <span>Đang trống (AVAILABLE)</span>
                <strong>{display(partnerStats.availableRooms, "Room")}</strong>
              </div>
              <div className="admin-stat-line">
                <span>Đang có khách (OCCUPIED)</span>
                <strong>{display(partnerStats.occupiedRooms, "Room")}</strong>
              </div>
              <div className="admin-stat-line">
                <span>Bảo trì (MAINTENANCE)</span>
                <strong>{display(partnerStats.maintenanceRooms, "Room")}</strong>
              </div>
              <div className="admin-stat-line">
                <span>Tạm ngưng (INACTIVE)</span>
                <strong>{display(partnerStats.inactiveRooms, "Room")}</strong>
              </div>
            </section>

            <section className="admin-summary">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2">
                  <Bell size={17} className="text-indigo-600" aria-hidden="true" />
                  Thông báo cá nhân
                </h2>
                <Link
                  href="/Notifications"
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Mở hộp thư →
                </Link>
              </div>
              <div className="admin-stat-line">
                <span>Chưa đọc</span>
                <strong>{display(partnerStats.unreadNotifications, "Notification")}</strong>
              </div>
            </section>
          </div>
        </div>

        {lastUpdated && <p className="text-xs text-slate-500">Cập nhật lúc {lastUpdated}</p>}
      </div>
    );
  }

  const cards = [
    {
      title: "Tổng doanh thu",
      value: formatVND(statsData.totalRevenue),
      icon: DollarSign,
      source: "Payment",
      href: "/Payments",
    },
    {
      title: "Đơn đặt phòng",
      value: statsData.totalBookings,
      icon: Calendar,
      source: "Booking",
      href: "/Bookings",
    },
    {
      title: "Phòng vật lý",
      value: statsData.totalRooms,
      icon: Bed,
      source: "Room",
      href: "/Rooms",
    },
    {
      title: "Khách sạn",
      value: statsData.totalHotels,
      icon: Building2,
      source: "Hotel",
      href: "/Hotels",
    },
  ];

  const bookingsUnavailable =
    bookingStatusesIncomplete || unavailableServices.includes("Booking");
  const chartColors: Record<string, string> = {
    "Đã xác nhận": "#059669",
    "Chờ thanh toán": "#d97706",
    "Đã hoàn thành": "#4f46e5",
    "Đã hủy": "#94a3b8",
  };

  return (
    <div className="admin-page" data-page="Overview">
      <PageHeader
        title="Tổng quan hoạt động"
        description="Theo dõi đặt phòng, doanh thu, tài nguyên và tình trạng hoạt động của 6 microservices LuxeStay."
      >
        <button
          onClick={fetchDashboardData}
          disabled={isLoading}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw size={16} className={isLoading ? "animate-spin" : ""} />
          Làm mới dữ liệu
        </button>
      </PageHeader>

      {unavailableServices.length > 0 && (
        <p role="alert" className="admin-form-error">
          Không tải được dữ liệu từ: {unavailableServices.join(", ")}. Các chỉ số tương ứng hiển thị bằng dấu —.
        </p>
      )}

      {/* KPI Cards */}
      <section className="admin-kpi-grid" aria-label="Chỉ số hoạt động">
        {cards.map((card) => (
          <Link
            href={card.href}
            className="admin-kpi block hover:border-indigo-300 transition-colors"
            key={card.title}
          >
            <div>
              <p>{card.title}</p>
              <card.icon size={19} aria-hidden="true" />
            </div>
            <strong>{display(card.value, card.source)}</strong>
          </Link>
        ))}
      </section>

      {/* 6 Microservices Health Strip */}
      {serviceHealth && (
        <section className="admin-summary" aria-label="Tình trạng 6 microservices">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Activity size={18} className="text-indigo-600" aria-hidden="true" />
              <h2>Trạng thái 6 Microservices (API Gateway)</h2>
            </div>
            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
              {Object.values(serviceHealth).filter((s) => s === "UP").length}/
              {Object.keys(serviceHealth).length} trực tuyến
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {Object.entries(serviceHealth).map(([key, status]) => {
              const isUp = status === "UP";
              return (
                <div
                  key={key}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold ${
                    isUp
                      ? "bg-emerald-50/60 border-emerald-200 text-emerald-800"
                      : "bg-rose-50 border-rose-200 text-rose-800"
                  }`}
                >
                  <span className="truncate">{SERVICE_LABELS[key] || key}</span>
                  <span
                    className={`inline-flex items-center gap-1 shrink-0 font-bold ${
                      isUp ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isUp ? "bg-emerald-500" : "bg-rose-500"
                      }`}
                    />
                    {status}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Charts + Account Stats */}
      <div className="admin-overview-grid">
        <section className="admin-summary">
          <h2>Trạng thái đặt phòng</h2>
          <p>Phân bổ theo trạng thái của các đơn đã tải.</p>
          {bookingsUnavailable ? (
            <p className="py-10">
              Danh sách đơn được phân trang; chưa đủ dữ liệu để tổng hợp theo trạng thái.
            </p>
          ) : isLoading ? (
            <p className="py-10" role="status">
              Đang tải thống kê…
            </p>
          ) : bookingStatusChart.length === 0 ? (
            <p className="py-10">Chưa có dữ liệu đặt phòng.</p>
          ) : (
            <ResponsiveContainer width="100%" height={260} minWidth={0}>
              <PieChart>
                <Pie
                  data={bookingStatusChart}
                  cx="50%"
                  cy="45%"
                  innerRadius={60}
                  outerRadius={90}
                  paddingAngle={3}
                  dataKey="value"
                  isAnimationActive={false}
                >
                  {bookingStatusChart.map((entry) => (
                    <Cell key={entry.name} fill={chartColors[entry.name]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend
                  iconType="circle"
                  iconSize={9}
                  wrapperStyle={{ fontSize: 13 }}
                />
              </PieChart>
            </ResponsiveContainer>
          )}
          <div className="admin-stat-line">
            <span>Chờ thanh toán</span>
            <strong>
              {bookingsUnavailable ? "—" : display(statsData.pendingBookings, "Booking")}
            </strong>
          </div>
          <div className="admin-stat-line">
            <span>Đã xác nhận</span>
            <strong>
              {bookingsUnavailable ? "—" : display(statsData.confirmedBookings, "Booking")}
            </strong>
          </div>
          <div className="admin-stat-line">
            <span>Đã hoàn thành / Đã hủy</span>
            <strong>
              {bookingsUnavailable
                ? "—"
                : display(statsData.completedBookings, "Booking") +
                  " / " +
                  display(statsData.cancelledBookings, "Booking")}
            </strong>
          </div>
        </section>

        <div className="space-y-6">
          <section className="admin-summary">
            <h2>Tài khoản hệ thống</h2>
            <p>
              {usersIncomplete
                ? "Phân bổ vai trò trên 100 tài khoản đầu tiên; không phải tổng toàn hệ thống."
                : "Phân bổ theo vai trò tài khoản."}
            </p>
            <div className="admin-stat-line">
              <span>Tổng tài khoản</span>
              <strong>{display(statsData.totalUsers, "User")}</strong>
            </div>
            <div className="admin-stat-line">
              <span>Khách hàng</span>
              <strong>{display(statsData.totalCustomers, "User")}</strong>
            </div>
            <div className="admin-stat-line">
              <span>Đối tác</span>
              <strong>{display(statsData.totalPartners, "User")}</strong>
            </div>
            <div className="admin-stat-line">
              <span>Quản trị viên</span>
              <strong>{display(statsData.totalAdmins, "User")}</strong>
            </div>
          </section>

          <section className="admin-summary">
            <h2>Doanh thu hôm nay</h2>
            <div className="admin-stat-line">
              <span>Thanh toán thành công</span>
              <strong>{display(formatVND(statsData.todayRevenue), "Payment")}</strong>
            </div>
          </section>
        </div>
      </div>

      {/* Recent Bookings Quick Feed */}
      {!isLoading && recentBookings.length > 0 && (
        <section className="admin-summary">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2>Đơn đặt phòng gần đây</h2>
              <p>5 giao dịch đặt phòng mới nhất từ Booking Service.</p>
            </div>
            <Link
              href="/Bookings"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline"
            >
              Xem tất cả
              <ArrowRight size={15} />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-xs">
                  <th className="py-2.5 pr-4 font-semibold">Mã đơn</th>
                  <th className="py-2.5 pr-4 font-semibold">Khách sạn</th>
                  <th className="py-2.5 pr-4 font-semibold">Khách ở</th>
                  <th className="py-2.5 pr-4 font-semibold">Lưu trú</th>
                  <th className="py-2.5 pr-4 font-semibold text-right">Tổng tiền</th>
                  <th className="py-2.5 font-semibold text-right">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentBookings.map((bk) => {
                  const badge = STATUS_BADGE[bk.trang_thai] || {
                    label: bk.trang_thai,
                    className: "bg-slate-100 text-slate-700 border-slate-200",
                  };
                  return (
                    <tr key={bk.id_dat_phong} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4 font-mono font-bold text-indigo-700">
                        {bk.ma_booking}
                      </td>
                      <td className="py-3 pr-4 font-medium text-slate-800">
                        {hotelNameMap[bk.id_khach_san] || `Khách sạn #${bk.id_khach_san}`}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {bk.khach_o?.ho_ten || "—"}
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-500 whitespace-nowrap">
                        {bk.ngay_nhan_phong} → {bk.ngay_tra_phong}
                      </td>
                      <td className="py-3 pr-4 text-right font-semibold text-slate-900 whitespace-nowrap">
                        {formatVND(Number(bk.tong_tien || 0))}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="admin-muted-note">
        <Info size={18} aria-hidden="true" />
        <p>
          Thống kê theo ngày, doanh thu theo khách sạn và doanh thu tháng chưa được cung cấp từ API hiện tại.
        </p>
      </div>
      {lastUpdated && <p className="text-xs text-slate-500">Cập nhật lúc {lastUpdated}</p>}
    </div>
  );
}
