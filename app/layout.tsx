import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "./globals.css";
import Analytics from "@/components/Analytics";

export const metadata: Metadata = {
  title: "GUO | Mỹ phẩm xanh sạch",
  description: "Khám phá sản phẩm chăm sóc da mặt, cơ thể và môi của GUO. Chọn quy cách và gửi yêu cầu tư vấn cho đội ngũ GUO.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body style={{ fontFamily: '"Be Vietnam Pro", Arial, sans-serif' }}>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
