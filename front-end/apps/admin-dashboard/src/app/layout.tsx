import type { Metadata } from "next";
import Navbar from "../components/Navbar";
import "./globals.css";

export const metadata: Metadata = {
  title: "Admin Dashboard - Hệ Thống Quản Lý Khách Sạn",
  description: "Trang quản trị toàn bộ hệ thống đặt phòng",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <body className="antialiased">
        <Navbar>{children}</Navbar>
      </body>
    </html>
  );
}
