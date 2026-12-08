import { ApiError, createApiClient } from "@repo/api-client";
import type { TaiKhoanResponse } from "@repo/types";

export function getApiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

export function getStoredAuthUser(): TaiKhoanResponse | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("auth_user");
    return raw ? (JSON.parse(raw) as TaiKhoanResponse) : null;
  } catch {
    return null;
  }
}

export function isPartnerRole(): boolean {
  return getStoredAuthUser()?.vai_tro === "PARTNER";
}

export const GATEWAY_API_BASE_URL =
  process.env.NEXT_PUBLIC_GATEWAY_URL ||
  process.env.NEXT_PUBLIC_GATEWAY_API_URL ||
  "http://localhost:8080/api/v1";

export const API_BASE_URL = GATEWAY_API_BASE_URL;
export const USER_API_BASE_URL = GATEWAY_API_BASE_URL;
export const ROOM_API_BASE_URL = GATEWAY_API_BASE_URL;
export const BOOKING_API_BASE_URL = GATEWAY_API_BASE_URL;
export const PAYMENT_API_BASE_URL = GATEWAY_API_BASE_URL;
export const NOTIFICATION_API_BASE_URL = GATEWAY_API_BASE_URL;

export function notifyNotificationsChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("admin:notifications-changed"));
  }
}

export const apiClient = createApiClient({
  baseUrl: GATEWAY_API_BASE_URL,
  gatewayUrl: GATEWAY_API_BASE_URL,
  userServiceUrl: GATEWAY_API_BASE_URL,
  roomServiceUrl: GATEWAY_API_BASE_URL,
  bookingServiceUrl: GATEWAY_API_BASE_URL,
  paymentServiceUrl: GATEWAY_API_BASE_URL,
  notificationServiceUrl: GATEWAY_API_BASE_URL,
  getAuthToken: () => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("auth_token");
      if (stored) return stored;
    }
    return null;
  },
  getRefreshToken: () => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("refresh_token");
    }
    return null;
  },
  onTokensRefreshed: (tokens) => {
    if (typeof window === "undefined") return;
    localStorage.setItem("auth_token", tokens.access_token);
    if (tokens.refresh_token) {
      localStorage.setItem("refresh_token", tokens.refresh_token);
    }
    if (tokens.user) {
      localStorage.setItem("auth_user", JSON.stringify(tokens.user));
    }
    document.cookie = `auth_token=${tokens.access_token}; path=/; max-age=86400; SameSite=Lax`;
  },
  onUnauthorized: () => {
    if (typeof window === "undefined") return;
    for (const key of ["auth_token", "refresh_token", "auth_user"]) {
      localStorage.removeItem(key);
    }
    document.cookie = "auth_token=; path=/; max-age=0; SameSite=Lax";
    if (window.location.pathname !== "/login") {
      window.location.replace("/login");
    }
  },
});
