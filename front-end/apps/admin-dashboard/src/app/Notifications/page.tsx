"use client";

import { PageHeader, TableRegion, Dialog } from "@/components/AdminUI";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Bell,
  Check,
  CheckCheck,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Eye,
  Inbox,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Button } from "@repo/ui/button";
import type {
  TaiKhoanResponse,
  ThongBaoItem,
  TrangThaiThongBao,
} from "@repo/types";
import { apiClient, isPartnerRole, notifyNotificationsChanged } from "@/lib/api";

const PAGE_SIZE = 15;

const notificationTypeLabels: Record<string, string> = {
  BOOKING_CONFIRMED: "Xác nhận đặt phòng",
  PAYMENT_SUCCESS: "Thanh toán thành công",
  BOOKING_CANCELLED: "Hủy đặt phòng",
  OTP: "Mã OTP",
  SYSTEM: "Thông báo hệ thống",
};

const deliveryStatusLabels: Record<TrangThaiThongBao, string> = {
  SENT: "Đã gửi",
  FAILED: "Thất bại",
  PENDING: "Đang chờ",
};

const roleLabels: Record<string, string> = {
  CUSTOMER: "Khách hàng",
  PARTNER: "Đối tác",
  ADMIN: "Quản trị viên",
};

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

type ScopeTab = "inbox" | "all";
type RecipientMode = "single" | "all_customers" | "all_partners" | "all_users";

export default function NotificationsPage() {
  const [partnerMode, setPartnerMode] = useState(false);
  const [activeTab, setActiveTab] = useState<ScopeTab>("inbox");

  const [notifications, setNotifications] = useState<ThongBaoItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);

  // Bộ lọc
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [recipientSearch, setRecipientSearch] = useState("");
  const [debouncedRecipient, setDebouncedRecipient] = useState("");

  const [isLoading, setIsLoading] = useState(true);
  const [notificationsLoadError, setNotificationsLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [toastMessage, setToastMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Modal Xem chi tiết thông báo
  const [viewingNotice, setViewingNotice] = useState<ThongBaoItem | null>(null);

  // Modal Gửi thông báo (Admin)
  const [isSendModalOpen, setIsSendModalOpen] = useState(false);
  const [usersList, setUsersList] = useState<TaiKhoanResponse[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [recipientMode, setRecipientMode] = useState<RecipientMode>("single");
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [channel, setChannel] = useState<"IN_APP" | "EMAIL">("IN_APP");
  const [sendTitle, setSendTitle] = useState("");
  const [sendMessage, setSendMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  useEffect(() => {
    setPartnerMode(isPartnerRole());
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedRecipient(recipientSearch.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [recipientSearch]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const fetchNotifications = useCallback(async () => {
    setIsLoading(true);
    try {
      const isAllTab = !isPartnerRole() && activeTab === "all";
      const params = {
        status: statusFilter === "all" ? undefined : statusFilter,
        notification_type: typeFilter === "all" ? undefined : typeFilter,
        recipient: isAllTab ? debouncedRecipient || undefined : undefined,
        page,
        page_size: PAGE_SIZE,
      };
      const result = isAllTab
        ? await apiClient.getAllNotifications(params)
        : await apiClient.getNotifications(params);
      setNotifications(result.items);
      setTotal(result.total);
      setTotalPages(result.total_pages || 1);
      setNotificationsLoadError(null);
    } catch (error) {
      const message = getErrorMessage(error, "Không thể tải danh sách thông báo.");
      setNotificationsLoadError(message);
      setToastMessage({ type: "error", text: message });
    } finally {
      setIsLoading(false);
    }
  }, [page, statusFilter, typeFilter, debouncedRecipient, activeTab]);

  useEffect(() => {
    void fetchNotifications();
  }, [fetchNotifications]);

  // Nạp danh sách tài khoản khi Admin mở modal gửi thông báo
  const openSendModal = async () => {
    setSendError(null);
    setSendTitle("");
    setSendMessage("");
    setRecipientMode("single");
    setChannel("IN_APP");
    setIsSendModalOpen(true);

    if (usersList.length === 0) {
      setLoadingUsers(true);
      try {
        const firstPage = await apiClient.getAdminUsers({ page: 1, page_size: 100 });
        const allItems = Array.isArray(firstPage.items) ? [...firstPage.items] : [];
        const pages = firstPage.total_pages || 1;
        for (let p = 2; p <= pages; p += 1) {
          const nextRes = await apiClient.getAdminUsers({ page: p, page_size: 100 });
          if (Array.isArray(nextRes.items)) allItems.push(...nextRes.items);
        }
        setUsersList(allItems);
        const firstNonAdmin = allItems.find((u) => u.vai_tro !== "ADMIN") || allItems[0];
        if (firstNonAdmin) {
          setSelectedUserId(String(firstNonAdmin.id_tai_khoan));
        }
      } catch (err) {
        setSendError(getErrorMessage(err, "Không thể tải danh sách tài khoản nhận."));
      } finally {
        setLoadingUsers(false);
      }
    }
  };

  const getTargetUsers = (): TaiKhoanResponse[] => {
    if (recipientMode === "single") {
      const target = usersList.find((u) => String(u.id_tai_khoan) === selectedUserId);
      return target ? [target] : [];
    }
    if (recipientMode === "all_customers") {
      return usersList.filter((u) => u.vai_tro === "CUSTOMER" && u.trang_thai === "ACTIVE");
    }
    if (recipientMode === "all_partners") {
      return usersList.filter((u) => u.vai_tro === "PARTNER" && u.trang_thai === "ACTIVE");
    }
    return usersList.filter(
      (u) => (u.vai_tro === "CUSTOMER" || u.vai_tro === "PARTNER") && u.trang_thai === "ACTIVE",
    );
  };

  const handleSendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendError(null);

    if (!sendMessage.trim()) {
      setSendError("Vui lòng nhập nội dung thông báo.");
      return;
    }

    const targets = getTargetUsers();
    if (targets.length === 0) {
      setSendError("Không có người nhận phù hợp nào được chọn.");
      return;
    }

    setSending(true);
    try {
      const results = await Promise.allSettled(
        targets.map((target) =>
          apiClient.sendNotification({
            loai_thong_bao: "SYSTEM",
            kenh_gui: channel,
            nguoi_nhan: target.email,
            id_tai_khoan: target.id_tai_khoan,
            du_lieu: {
              title: sendTitle.trim() || "Thông báo từ Quản trị viên LuxeStay",
              message: sendMessage.trim(),
            },
          }),
        ),
      );

      const okCount = results.filter((r) => r.status === "fulfilled").length;
      const failCount = results.length - okCount;

      if (okCount === 0) {
        setSendError("Gửi thông báo thất bại. Vui lòng kiểm tra Notification Service.");
        return;
      }

      setToastMessage({
        type: failCount > 0 ? "error" : "success",
        text:
          failCount > 0
            ? `Đã gửi thành công ${okCount}/${results.length} thông báo (${failCount} lỗi).`
            : `Đã gửi thông báo thành công tới ${okCount} tài khoản!`,
      });
      setIsSendModalOpen(false);
      await fetchNotifications();
    } finally {
      setSending(false);
    }
  };

  const handleMarkAsRead = async (notification: ThongBaoItem): Promise<boolean> => {
    const notificationId = notification.id_thong_bao;
    setBusyId(notificationId);
    setNotifications((current) =>
      current.map((item) =>
        item.id_thong_bao === notificationId ? { ...item, is_read: true } : item,
      ),
    );
    try {
      const updated = await apiClient.markNotificationAsRead(notificationId);
      setNotifications((current) =>
        current.map((item) =>
          item.id_thong_bao === updated.id_thong_bao ? updated : item,
        ),
      );
      notifyNotificationsChanged();
      setToastMessage({
        type: "success",
        text: `Đã đánh dấu thông báo #${notification.id_thong_bao} là đã đọc.`,
      });
      return true;
    } catch (error) {
      setNotifications((current) =>
        current.map((item) =>
          item.id_thong_bao === notificationId
            ? { ...item, is_read: notification.is_read }
            : item,
        ),
      );
      setToastMessage({
        type: "error",
        text: getErrorMessage(error, "Không thể đánh dấu thông báo đã đọc."),
      });
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllReadOnPage = async () => {
    const unread = notifications.filter((n) => !n.is_read);
    if (unread.length === 0) return;
    setMarkingAll(true);
    try {
      const results = await Promise.allSettled(
        unread.map((item) => apiClient.markNotificationAsRead(item.id_thong_bao)),
      );
      const okCount = results.filter((r) => r.status === "fulfilled").length;
      const failCount = results.length - okCount;
      if (okCount > 0) {
        notifyNotificationsChanged();
      }
      setToastMessage({
        type: failCount === 0 ? "success" : "error",
        text:
          failCount === 0
            ? `Đã đánh dấu đã đọc ${okCount} thông báo.`
            : `Đánh dấu thành công ${okCount}/${results.length} thông báo (${failCount} lỗi).`,
      });
      await fetchNotifications();
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDelete = async (notification: ThongBaoItem) => {
    const confirmed = window.confirm(
      `Bạn có chắc muốn xóa thông báo #${notification.id_thong_bao}?`,
    );
    if (!confirmed) return;

    setBusyId(notification.id_thong_bao);
    try {
      await apiClient.deleteNotification(notification.id_thong_bao);
      notifyNotificationsChanged();
      setNotifications((current) =>
        current.filter((item) => item.id_thong_bao !== notification.id_thong_bao),
      );
      const nextTotal = Math.max(0, total - 1);
      setTotal(nextTotal);
      setTotalPages(Math.max(1, Math.ceil(nextTotal / PAGE_SIZE)));
      if (notifications.length === 1 && page > 1) {
        setPage((current) => Math.max(1, current - 1));
      }
      setToastMessage({
        type: "success",
        text: `Đã xóa thông báo #${notification.id_thong_bao}.`,
      });
    } catch (error) {
      setToastMessage({
        type: "error",
        text: getErrorMessage(error, "Không thể xóa thông báo."),
      });
    } finally {
      setBusyId(null);
    }
  };

  const getDeliveryStatusBadge = (status: TrangThaiThongBao) => {
    const styles: Record<TrangThaiThongBao, string> = {
      SENT: "bg-emerald-50 text-emerald-700 border-emerald-200",
      FAILED: "bg-rose-50 text-rose-700 border-rose-200",
      PENDING: "bg-amber-50 text-amber-700 border-amber-200",
    };

    return (
      <span
        className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${styles[status]}`}
      >
        {deliveryStatusLabels[status] || status}
      </span>
    );
  };

  const unreadOnPage = notifications.filter((item) => !item.is_read).length;
  const targetPreviewCount = getTargetUsers().length;

  return (
    <div className="admin-page" data-page="Notifications">
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-2 rounded-xl border px-4 py-3 text-sm shadow-lg ${
            toastMessage.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {toastMessage.type === "success" ? (
            <CheckCircle className="h-5 w-5 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
          )}
          <span>{toastMessage.text}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Đóng thông báo"
            className="ml-2 hover:opacity-75"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <PageHeader
        title={partnerMode ? "Hộp thư thông báo" : "Trung tâm thông báo"}
        description={
          partnerMode
            ? "Nhận thông báo phê duyệt khách sạn, thay đổi trạng thái và tin nhắn từ Quản trị viên."
            : "Nhận thông báo hệ thống, theo dõi lịch sử gửi toàn hệ thống và gửi thông báo trực tiếp tới Khách hàng hoặc Đối tác."
        }
      >
        {!partnerMode && (
          <button
            type="button"
            onClick={() => void openSendModal()}
            className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors shadow-sm"
          >
            <Send className="h-4 w-4" />
            <span>Gửi Thông Báo</span>
          </button>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void fetchNotifications()}
          disabled={isLoading}
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          Làm mới
        </Button>
      </PageHeader>

      {/* Tabs cho Admin: Hộp thư cá nhân vs Lịch sử gửi toàn hệ thống */}
      {!partnerMode && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab("inbox");
              setRecipientSearch("");
              setDebouncedRecipient("");
              setPage(1);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${
              activeTab === "inbox"
                ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <Inbox className="h-4 w-4" />
            Hộp thư của tôi (Admin)
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("all");
              setPage(1);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${
              activeTab === "all"
                ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <Users className="h-4 w-4" />
            Toàn hệ thống (Khách hàng & Đối tác)
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">
            Tổng thông báo theo bộ lọc
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{total}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">
            Chưa đọc trên trang này
          </p>
          <p className="mt-2 text-3xl font-bold text-indigo-700">{unreadOnPage}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">
            Đã đọc trên trang này
          </p>
          <p className="mt-2 text-3xl font-bold text-emerald-700">
            {notifications.filter((item) => item.is_read).length}
          </p>
        </div>
      </section>

      {/* Main Table Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center lg:justify-between admin-toolbar">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <h2 className="font-semibold text-slate-900">
                {activeTab === "all"
                  ? "Lịch sử gửi toàn hệ thống"
                  : "Danh sách thông báo của bạn"}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Hiển thị {notifications.length} / {total} thông báo
              </p>
            </div>
            {activeTab === "inbox" && unreadOnPage > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={() => void handleMarkAllReadOnPage()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                {markingAll ? "Đang xử lý..." : "Đọc tất cả trang này"}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeTab === "all" && (
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={recipientSearch}
                  onChange={(e) => setRecipientSearch(e.target.value)}
                  placeholder="Tìm theo email người nhận..."
                  className="pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white outline-none"
                />
              </div>
            )}

            <select
              value={typeFilter}
              onChange={(event) => {
                setTypeFilter(event.target.value);
                setPage(1);
              }}
              aria-label="Loại thông báo"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">Tất cả loại</option>
              <option value="SYSTEM">Hệ thống</option>
              <option value="BOOKING_CONFIRMED">Xác nhận đặt phòng</option>
              <option value="PAYMENT_SUCCESS">Thanh toán thành công</option>
              <option value="BOOKING_CANCELLED">Hủy đặt phòng</option>
              <option value="OTP">Mã OTP</option>
            </select>

            <select
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setPage(1);
              }}
              aria-label="Trạng thái gửi"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="SENT">Đã gửi</option>
              <option value="PENDING">Đang chờ</option>
              <option value="FAILED">Thất bại</option>
            </select>
          </div>
        </div>

        <TableRegion label="Bảng quản lý thông báo" busy={isLoading}>
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold" scope="col">ID</th>
                <th className="px-5 py-3 font-semibold" scope="col">Nội dung thông báo</th>
                {activeTab === "all" && (
                  <th className="px-5 py-3 font-semibold" scope="col">Người nhận</th>
                )}
                <th className="px-5 py-3 font-semibold" scope="col">Kênh gửi</th>
                <th className="px-5 py-3 font-semibold" scope="col">Trạng thái gửi</th>
                <th className="px-5 py-3 font-semibold" scope="col">Trạng thái đọc</th>
                <th className="px-5 py-3 text-center font-semibold" scope="col">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={activeTab === "all" ? 7 : 6} className="px-5 py-14 text-center text-slate-500">
                    <span className="inline-flex items-center gap-2">
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      Đang tải thông báo...
                    </span>
                  </td>
                </tr>
              ) : notificationsLoadError && notifications.length === 0 ? (
                <tr>
                  <td colSpan={activeTab === "all" ? 7 : 6} className="px-5 py-14 text-center">
                    <AlertCircle className="mx-auto mb-2 h-8 w-8 text-rose-500" />
                    <p className="font-medium text-rose-700">
                      Không thể tải danh sách thông báo
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{notificationsLoadError}</p>
                    <button
                      type="button"
                      onClick={() => void fetchNotifications()}
                      className="mt-3 inline-flex items-center gap-2 rounded-lg border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <RefreshCw className="h-4 w-4" />
                      Thử tải lại
                    </button>
                  </td>
                </tr>
              ) : notifications.length === 0 ? (
                <tr>
                  <td colSpan={activeTab === "all" ? 7 : 6} className="px-5 py-14 text-center">
                    <Bell className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                    <p className="font-medium text-slate-600">Không có thông báo nào</p>
                    <p className="mt-1 text-xs text-slate-400">
                      {!partnerMode
                        ? "Bấm nút 'Gửi Thông Báo' phía trên để gửi thông báo đến Khách hàng hoặc Đối tác."
                        : "Các thông báo phê duyệt khách sạn hoặc tin nhắn từ Admin sẽ hiển thị tại đây."}
                    </p>
                  </td>
                </tr>
              ) : (
                notifications.map((notification) => {
                  const displayTitle =
                    notification.noi_dung?.tieu_de ||
                    notificationTypeLabels[notification.loai_thong_bao] ||
                    notification.loai_thong_bao;

                  return (
                    <tr
                      key={notification.id_thong_bao}
                      className={`transition-colors hover:bg-slate-50 ${
                        notification.is_read ? "" : "bg-indigo-50/30"
                      }`}
                    >
                      <td className="whitespace-nowrap px-5 py-4 font-mono text-xs text-slate-500">
                        #{notification.id_thong_bao}
                      </td>

                      <td className="px-5 py-4 max-w-md">
                        <div className="font-semibold text-slate-900">{displayTitle}</div>
                        {notification.noi_dung?.noi_dung_text && (
                          <p className="mt-1 text-xs text-slate-600 leading-relaxed line-clamp-2 whitespace-normal">
                            {notification.noi_dung.noi_dung_text}
                          </p>
                        )}
                        <div className="mt-1 text-[11px] text-slate-400">
                          {notificationTypeLabels[notification.loai_thong_bao] ??
                            notification.loai_thong_bao}
                          {notification.ma_booking ? ` · ${notification.ma_booking}` : ""} ·{" "}
                          {new Date(notification.ngay_tao).toLocaleString("vi-VN")}
                        </div>
                      </td>

                      {activeTab === "all" && (
                        <td className="px-5 py-4 text-xs">
                          <div className="font-medium text-slate-800">
                            {notification.nguoi_nhan}
                          </div>
                          {notification.id_tai_khoan != null && (
                            <div className="text-slate-400 mt-0.5">
                              Account #{notification.id_tai_khoan}
                            </div>
                          )}
                        </td>
                      )}

                      <td className="px-5 py-4">
                        <span className="inline-flex items-center gap-1.5 text-slate-700 text-xs font-medium">
                          {notification.kenh_gui === "IN_APP" ? (
                            <Bell className="h-3.5 w-3.5 text-indigo-500" />
                          ) : (
                            <Mail className="h-3.5 w-3.5 text-slate-400" />
                          )}
                          {notification.kenh_gui === "IN_APP"
                            ? "Trong ứng dụng"
                            : notification.kenh_gui === "EMAIL"
                              ? "Email"
                              : notification.kenh_gui}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        {getDeliveryStatusBadge(notification.trang_thai)}
                      </td>

                      <td className="px-5 py-4">
                        {notification.is_read ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                            <Check className="h-4 w-4" />
                            Đã đọc
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
                            <span className="h-2 w-2 rounded-full bg-indigo-500" />
                            Chưa đọc
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center justify-center gap-1.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setViewingNotice(notification)}
                            title="Xem chi tiết thông báo"
                            className="text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                          >
                            <Eye className="h-4 w-4" />
                            <span className="sr-only">Xem chi tiết</span>
                          </Button>

                          {activeTab === "inbox" && !notification.is_read && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busyId === notification.id_thong_bao}
                              onClick={() => void handleMarkAsRead(notification)}
                              title="Đánh dấu đã đọc"
                            >
                              <Check className="mr-1.5 h-4 w-4" />
                              Đánh dấu đã đọc
                            </Button>
                          )}

                          {activeTab === "inbox" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              disabled={busyId === notification.id_thong_bao}
                              onClick={() => void handleDelete(notification)}
                              title="Xóa thông báo"
                            >
                              <Trash2 className="h-4 w-4" />
                              <span className="sr-only">Xóa</span>
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </TableRegion>

        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4 text-xs text-slate-500">
          <span>
            Trang <span className="font-semibold text-slate-800">{page}</span> / {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || isLoading}
              aria-label="Trang trước"
              className="rounded-lg border border-slate-200 p-1.5 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              disabled={page >= totalPages || isLoading}
              aria-label="Trang sau"
              className="rounded-lg border border-slate-200 p-1.5 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* ── MODAL GỬI THÔNG BÁO (ADMIN -> CUSTOMER / PARTNER) ──────────────── */}
      {isSendModalOpen && (
        <Dialog
          label="Gửi thông báo mới"
          onClose={() => !sending && setIsSendModalOpen(false)}
          className="rounded-2xl max-w-xl w-full border border-slate-200"
        >
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Send className="h-5 w-5 text-indigo-600" />
                Gửi Thông Báo Mới
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Gửi thông báo trực tiếp tới Khách hàng, Đối tác hoặc toàn hệ thống qua Notification Service
              </p>
            </div>
            <button
              type="button"
              onClick={() => !sending && setIsSendModalOpen(false)}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              aria-label="Đóng"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSendSubmit} className="p-6 space-y-4">
            {sendError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{sendError}</span>
              </div>
            )}

            {/* Chọn phạm vi người nhận */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Đối tượng nhận thông báo
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: "single", label: "Một tài khoản cụ thể" },
                  { id: "all_customers", label: "Tất cả Khách hàng" },
                  { id: "all_partners", label: "Tất cả Đối tác" },
                  { id: "all_users", label: "Toàn bộ Khách & Đối tác" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRecipientMode(opt.id as RecipientMode)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border text-left transition-colors ${
                      recipientMode === opt.id
                        ? "bg-indigo-50 border-indigo-400 text-indigo-800"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {recipientMode === "single" && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Chọn tài khoản nhận
                </label>
                {loadingUsers ? (
                  <p className="text-xs text-slate-500">Đang tải danh sách tài khoản...</p>
                ) : (
                  <select
                    value={selectedUserId}
                    onChange={(e) => setSelectedUserId(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl bg-white outline-none"
                  >
                    {usersList.map((u) => (
                      <option key={u.id_tai_khoan} value={u.id_tai_khoan}>
                        [{roleLabels[u.vai_tro] || u.vai_tro}] {u.ten_dang_nhap} — {u.email}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Kênh gửi */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Kênh gửi
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as "IN_APP" | "EMAIL")}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl bg-white outline-none"
              >
                <option value="IN_APP">Thông báo trong ứng dụng (IN_APP)</option>
                <option value="EMAIL">Gửi Email & Lưu hộp thư (EMAIL)</option>
              </select>
            </div>

            {/* Tiêu đề */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tiêu đề thông báo
              </label>
              <input
                type="text"
                value={sendTitle}
                onChange={(e) => setSendTitle(e.target.value)}
                placeholder="VD: Ưu đãi cuối tuần hoặc Thông báo cập nhật chính sách"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl outline-none focus:border-indigo-500"
              />
            </div>

            {/* Nội dung */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nội dung chi tiết <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={4}
                required
                value={sendMessage}
                onChange={(e) => setSendMessage(e.target.value)}
                placeholder="Nhập nội dung thông báo gửi tới người nhận..."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl outline-none focus:border-indigo-500"
              />
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                Sẽ gửi tới: <strong className="text-indigo-700">{targetPreviewCount}</strong> tài khoản
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => setIsSendModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={sending || targetPreviewCount === 0}
                  className="flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl disabled:opacity-50"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>{sending ? "Đang gửi..." : "Gửi ngay"}</span>
                </button>
              </div>
            </div>
          </form>
        </Dialog>
      )}

      {/* ── MODAL XEM CHI TIẾT THÔNG BÁO ────────────────────────────────────── */}
      {viewingNotice && (
        <Dialog
          label="Chi tiết thông báo"
          onClose={() => setViewingNotice(null)}
          className="rounded-2xl max-w-lg w-full border border-slate-200"
        >
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Chi tiết thông báo #{viewingNotice.id_thong_bao}
              </h3>
              <p className="text-xs text-slate-500">
                {new Date(viewingNotice.ngay_tao).toLocaleString("vi-VN")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setViewingNotice(null)}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              aria-label="Đóng"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="p-6 space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-xl text-xs">
              <div>
                <span className="text-slate-400 block">Loại thông báo</span>
                <span className="font-semibold text-slate-800">
                  {notificationTypeLabels[viewingNotice.loai_thong_bao] ??
                    viewingNotice.loai_thong_bao}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Người nhận</span>
                <span className="font-semibold text-slate-800 break-all">
                  {viewingNotice.nguoi_nhan}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Kênh gửi</span>
                <span className="font-semibold text-slate-800">
                  {viewingNotice.kenh_gui === "IN_APP" ? "Trong ứng dụng" : viewingNotice.kenh_gui}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Trạng thái</span>
                <span className="font-semibold text-slate-800">
                  {deliveryStatusLabels[viewingNotice.trang_thai] || viewingNotice.trang_thai}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Tiêu đề
              </h4>
              <p className="font-semibold text-slate-900">
                {viewingNotice.noi_dung?.tieu_de ||
                  notificationTypeLabels[viewingNotice.loai_thong_bao] ||
                  viewingNotice.loai_thong_bao}
              </p>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Nội dung
              </h4>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 text-slate-700 whitespace-pre-line leading-relaxed text-xs">
                {viewingNotice.noi_dung?.noi_dung_text || "Không có nội dung văn bản."}
              </div>
            </div>
          </div>

          <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2">
            {activeTab === "inbox" && !viewingNotice.is_read && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await handleMarkAsRead(viewingNotice);
                  if (ok) {
                    setViewingNotice({ ...viewingNotice, is_read: true });
                  }
                }}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
              >
                Đánh dấu đã đọc
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewingNotice(null)}
              className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200"
            >
              Đóng
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
