"use client";

import { useEffect, useState, useCallback } from "react";
import { Users, Building2, Bed, Calendar, DollarSign, RefreshCw, Info } from "lucide-react";
import { PageHeader } from "@/components/AdminUI";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { apiClient } from "@/lib/api";

const formatVND = (amount: number) => {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(amount);
};

export default function AdminDashboardPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>("");
  const [unavailableServices, setUnavailableServices] = useState<string[]>([]);
  const [usersIncomplete, setUsersIncomplete] = useState(false);
  const [bookingStatusesIncomplete, setBookingStatusesIncomplete] = useState(false);

  // Dữ liệu thống kê thời gian thực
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
    try {
      // 1. Lấy dữ liệu Người dùng từ user-service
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

      // 2. Lấy dữ liệu Khách sạn từ hotel-service
      let totalHotels = 0;
      try {
        const hotelsRes = await apiClient.getHotels({ page: 1, page_size: 50 });
        totalHotels = hotelsRes.total ?? hotelsRes.items.length;
      } catch (e) {
        console.warn("Không thể tải khách sạn:", e);
        failedServices.push("Hotel");
      }

      // 3. Lấy dữ liệu Phòng từ room-service
      let totalRooms = 0;
      try {
        const roomsRes = await apiClient.getRooms({ page: 1, page_size: 100 });
        totalRooms = roomsRes.total || (roomsRes.items || []).length;
      } catch (e) {
        console.warn("Không thể tải phòng:", e);
        failedServices.push("Room");
      }

      // 4. Lấy dữ liệu Đơn đặt phòng từ booking-service
      let totalBookings = 0;
      let pendingBookings = 0;
      let confirmedBookings = 0;
      let completedBookings = 0;
      let cancelledBookings = 0;
      let bookingsList: any[] = [];

      try {
        const bookingsRes = await apiClient.getBookings({ page: 1, page_size: 100 });
        bookingsList = bookingsRes.items || [];
        totalBookings = bookingsRes.total ?? bookingsList.length;
        if (totalBookings > bookingsList.length) {
          setBookingStatusesIncomplete(true);
        }

        pendingBookings = bookingsList.filter(
          (b: any) => b.trang_thai === "PENDING_PAYMENT"
        ).length;
        confirmedBookings = bookingsList.filter(
          (b: any) => b.trang_thai === "CONFIRMED"
        ).length;
        completedBookings = bookingsList.filter(
          (b: any) => b.trang_thai === "COMPLETED"
        ).length;
        cancelledBookings = bookingsList.filter(
          (b: any) => b.trang_thai === "CANCELLED"
        ).length;
      } catch (e) {
        console.warn("Không thể tải đơn đặt:", e);
        failedServices.push("Booking");
      }

      // 5. Lấy dữ liệu Doanh thu từ payment-service
      let totalRevenue = 0;
      let todayRevenue = 0;
      let monthRevenue: number | null = null;

      try {
        const paymentStats: any = await apiClient.getPaymentStats();
        totalRevenue =
          paymentStats.total_revenue ||
          paymentStats.tong_doanh_thu ||
          0;

        // Lấy doanh thu hôm nay thực tế từ backend stats API
        todayRevenue =
          paymentStats.today_revenue ??
          paymentStats.doanh_thu_hom_nay ??
          0;
      } catch (e) {
        console.warn("Không thể tải doanh thu:", e);
        failedServices.push("Payment");
      }
      setUnavailableServices(failedServices);

      // Cập nhật State tổng thể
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
        totalRevenue,
        todayRevenue,
        monthRevenue,
      });

      // Tạo dữ liệu biểu đồ trạng thái booking
      const statusChart = [
        { name: "Đã xác nhận", value: confirmedBookings },
        { name: "Chờ thanh toán", value: pendingBookings },
        { name: "Đã hoàn thành", value: completedBookings },
        { name: "Đã hủy", value: cancelledBookings },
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

  const cards = [
    { title: "Tổng doanh thu", value: formatVND(statsData.totalRevenue), icon: DollarSign, source: "Payment" },
    { title: "Đơn đặt phòng", value: statsData.totalBookings, icon: Calendar, source: "Booking" },
    { title: "Phòng vật lý", value: statsData.totalRooms, icon: Bed, source: "Room" },
    { title: "Khách sạn", value: statsData.totalHotels, icon: Building2, source: "Hotel" },
  ];
  const display = (value: string | number, source: string) => isLoading ? "…" : unavailableServices.includes(source) ? "—" : typeof value === "number" ? value.toLocaleString("vi-VN") : value;
  const bookingsUnavailable = bookingStatusesIncomplete || unavailableServices.includes("Booking");
  const chartColors: Record<string,string> = { "Đã xác nhận": "#059669", "Chờ thanh toán": "#d97706", "Đã hoàn thành": "#4f46e5", "Đã hủy": "#94a3b8" };
  return <div className="admin-page" data-page="Overview">
    <PageHeader title="Tổng quan hoạt động" description="Theo dõi đặt phòng, doanh thu và các nguồn lực của LuxeStay.">
      <button onClick={fetchDashboardData} disabled={isLoading} className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-700"><RefreshCw size={16} className={isLoading ? "animate-spin" : ""} />Làm mới dữ liệu</button>
    </PageHeader>
    {unavailableServices.length > 0 && <p role="alert" className="admin-form-error">Không tải được dữ liệu từ: {unavailableServices.join(", ")}. Các chỉ số tương ứng hiển thị bằng dấu —.</p>}
    <section className="admin-kpi-grid" aria-label="Chỉ số hoạt động">
      {cards.map(card=><div className="admin-kpi" key={card.title}><div><p>{card.title}</p><card.icon size={19} aria-hidden="true" /></div><strong>{display(card.value,card.source)}</strong></div>)}
    </section>
    <div className="admin-overview-grid">
      <section className="admin-summary"><h2>Trạng thái đặt phòng</h2><p>Phân bổ theo trạng thái của các đơn đã tải.</p>
        {bookingsUnavailable ? <p className="py-10">Danh sách đơn được phân trang; chưa đủ dữ liệu để tổng hợp theo trạng thái.</p> : isLoading ? <p className="py-10" role="status">Đang tải thống kê…</p> : bookingStatusChart.length===0 ? <p className="py-10">Chưa có dữ liệu đặt phòng.</p> : <ResponsiveContainer width="100%" height={260} minWidth={0}>
          <PieChart><Pie data={bookingStatusChart} cx="50%" cy="45%" innerRadius={60} outerRadius={90} paddingAngle={3} dataKey="value" isAnimationActive={false}>
            {bookingStatusChart.map(entry=><Cell key={entry.name} fill={chartColors[entry.name]} />)}
          </Pie><Tooltip /><Legend iconType="circle" iconSize={9} wrapperStyle={{fontSize:13}} /></PieChart>
        </ResponsiveContainer>}
        <div className="admin-stat-line"><span>Chờ thanh toán</span><strong>{bookingsUnavailable ? "—" : display(statsData.pendingBookings,"Booking")}</strong></div>
        <div className="admin-stat-line"><span>Đã xác nhận</span><strong>{bookingsUnavailable ? "—" : display(statsData.confirmedBookings,"Booking")}</strong></div>
        <div className="admin-stat-line"><span>Đã hoàn thành / Đã hủy</span><strong>{bookingsUnavailable ? "—" : display(statsData.completedBookings,"Booking")+" / "+display(statsData.cancelledBookings,"Booking")}</strong></div>
      </section>
      <div className="space-y-6">
        <section className="admin-summary"><h2>Tài khoản hệ thống</h2><p>{usersIncomplete ? "Phân bổ vai trò trên 100 tài khoản đầu tiên; không phải tổng toàn hệ thống." : "Phân bổ theo vai trò tài khoản."}</p>
          <div className="admin-stat-line"><span>Tổng tài khoản</span><strong>{display(statsData.totalUsers,"User")}</strong></div>
          <div className="admin-stat-line"><span>Khách hàng</span><strong>{display(statsData.totalCustomers,"User")}</strong></div>
          <div className="admin-stat-line"><span>Đối tác</span><strong>{display(statsData.totalPartners,"User")}</strong></div>
          <div className="admin-stat-line"><span>Quản trị viên</span><strong>{display(statsData.totalAdmins,"User")}</strong></div>
        </section>
        <section className="admin-summary"><h2>Doanh thu hôm nay</h2><div className="admin-stat-line"><span>Thanh toán thành công</span><strong>{display(formatVND(statsData.todayRevenue),"Payment")}</strong></div></section>
      </div>
    </div>
    <div className="admin-muted-note"><Info size={18} aria-hidden="true" /><p>Thống kê theo ngày, doanh thu theo khách sạn và doanh thu tháng chưa được cung cấp từ API hiện tại.</p></div>
    {lastUpdated && <p className="text-xs text-slate-500">Cập nhật lúc {lastUpdated}</p>}
  </div>;
}
