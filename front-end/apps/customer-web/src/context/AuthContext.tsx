"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { apiClient } from "@/lib/api";

export interface CustomerUser {
  id?: number | string;
  ho_ten: string;
  email: string;
  sdt?: string;
  vai_tro?: string;
}

interface AuthContextType {
  user: CustomerUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isAuthModalOpen: boolean;
  authModalMode: "login" | "register";
  openAuthModal: (mode?: "login" | "register") => void;
  closeAuthModal: () => void;
  login: (emailOrUsername: string, pass: string) => Promise<boolean>;
  register: (payload: {
    ten_dang_nhap: string;
    email: string;
    mat_khau: string;
    ho_ten: string;
    sdt?: string;
  }) => Promise<boolean>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CustomerUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"login" | "register">("login");

  useEffect(() => {
    try {
      const savedToken = localStorage.getItem("customer_token");
      const savedUser = localStorage.getItem("customer_user");
      if (savedToken && savedUser) {
        setToken(savedToken);
        setUser(JSON.parse(savedUser));
      }
    } catch (e) {
      console.error("Error reading customer auth state", e);
    } finally {
      setIsLoading(false);
    }

    const handleExpired = () => {
      setToken(null);
      setUser(null);
    };
    const handleUpdated = () => {
      const nextToken = localStorage.getItem("customer_token");
      if (nextToken) setToken(nextToken);
    };
    window.addEventListener("customer:auth-expired", handleExpired);
    window.addEventListener("customer:auth-updated", handleUpdated);
    return () => {
      window.removeEventListener("customer:auth-expired", handleExpired);
      window.removeEventListener("customer:auth-updated", handleUpdated);
    };
  }, []);

  const applySessionFromTokens = async (tokenRes: Awaited<ReturnType<typeof apiClient.login>>, fallbackIdentifier: string) => {
    if (!tokenRes.access_token) {
      throw new Error("Không nhận được token xác thực");
    }

    const accessToken = tokenRes.access_token;
    localStorage.setItem("customer_token", accessToken);
    if (tokenRes.refresh_token) {
      localStorage.setItem("customer_refresh_token", tokenRes.refresh_token);
    }
    setToken(accessToken);

    let customerProfile: CustomerUser | null = null;
    if (tokenRes.user) {
      const u = tokenRes.user;
      const profile = u.profile || u.nguoi_dung;
      const fullName =
        u.ho_va_ten ||
        profile?.ho_va_ten ||
        (profile ? [profile.ho, profile.ten].filter(Boolean).join(" ") : "") ||
        u.ten_dang_nhap;
      customerProfile = {
        id: u.id_tai_khoan,
        ho_ten: fullName || u.ten_dang_nhap,
        email: u.email,
        sdt: u.sdt || undefined,
        vai_tro: u.vai_tro,
      };
    }

    // Luôn nạp hồ sơ đầy đủ từ /users/me để đảm bảo có sdt và thông tin mới nhất
    try {
      const me = await apiClient.getMe();
      const profile = me.profile || me.nguoi_dung;
      const fullName =
        profile?.ho_va_ten ||
        (profile ? [profile.ho, profile.ten].filter(Boolean).join(" ") : "") ||
        me.ho_va_ten ||
        me.ten_dang_nhap;
      customerProfile = {
        id: me.id_tai_khoan,
        ho_ten: fullName || me.ten_dang_nhap,
        email: me.email,
        sdt: me.sdt || undefined,
        vai_tro: me.vai_tro,
      };
    } catch {
      if (!customerProfile) {
        customerProfile = {
          ho_ten: fallbackIdentifier.split("@")[0],
          email: fallbackIdentifier,
        };
      }
    }

    localStorage.setItem("customer_user", JSON.stringify(customerProfile));
    setUser(customerProfile);
    setIsAuthModalOpen(false);
  };

  const openAuthModal = (mode: "login" | "register" = "login") => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  };

  const closeAuthModal = () => {
    setIsAuthModalOpen(false);
  };

  const login = async (emailOrUsername: string, pass: string): Promise<boolean> => {
    try {
      const tokenRes = await apiClient.login({
        ten_dang_nhap_hoac_email: emailOrUsername,
        mat_khau: pass,
      });
      await applySessionFromTokens(tokenRes, emailOrUsername);
      return true;
    } catch (err: any) {
      console.error("Login failed:", err);
      throw err;
    }
  };

  const register = async (payload: {
    ten_dang_nhap: string;
    email: string;
    mat_khau: string;
    ho_ten: string;
    sdt?: string;
  }): Promise<boolean> => {
    try {
      const nameParts = payload.ho_ten.trim().split(" ");
      const ho = nameParts.length > 1 ? nameParts[0] : "";
      const ten = nameParts.length > 1 ? nameParts.slice(1).join(" ") : nameParts[0];

      const tokenRes = await apiClient.register({
        ten_dang_nhap: payload.ten_dang_nhap,
        email: payload.email,
        mat_khau: payload.mat_khau,
        ho,
        ten,
        sdt: payload.sdt,
        vai_tro: "CUSTOMER",
      });

      await applySessionFromTokens(tokenRes, payload.email);
      return true;
    } catch (err: any) {
      console.error("Register failed:", err);
      throw err;
    }
  };

  const refreshUser = async () => {
    try {
      const me = await apiClient.getMe();
      const profile = me.profile || me.nguoi_dung;
      const fullName =
        profile?.ho_va_ten ||
        (profile ? [profile.ho, profile.ten].filter(Boolean).join(" ") : "") ||
        me.ho_va_ten ||
        me.ten_dang_nhap;
      const updated: CustomerUser = {
        id: me.id_tai_khoan,
        ho_ten: fullName || me.ten_dang_nhap,
        email: me.email,
        sdt: me.sdt || undefined,
        vai_tro: me.vai_tro,
      };
      localStorage.setItem("customer_user", JSON.stringify(updated));
      setUser(updated);
    } catch (err) {
      console.error("Failed to refresh customer profile:", err);
    }
  };

  const logout = () => {
    localStorage.removeItem("customer_token");
    localStorage.removeItem("customer_refresh_token");
    localStorage.removeItem("customer_user");
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!token,
        isLoading,
        isAuthModalOpen,
        authModalMode,
        openAuthModal,
        closeAuthModal,
        login,
        register,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
