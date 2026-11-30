import "./globals.css";
import { Cairo, Teko, Lalezar } from "next/font/google";
import Spotlight from "../components/Spotlight";

// خطوط محلية عبر next/font: بلا طلبات خارجية تعطّل الرسم الأول، وبلا قفزة في التخطيط
const cairo = Cairo({ subsets: ["arabic", "latin"], weight: ["400", "600", "700", "800", "900"], variable: "--f-cairo", display: "swap" });
const teko = Teko({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--f-teko", display: "swap" });
const lalezar = Lalezar({ subsets: ["arabic", "latin"], weight: "400", variable: "--f-lalezar", display: "swap" });

export const metadata = {
  title: "دوري الأبطال",
  description: "منصة إدارة دوري كرة القدم — الترتيب، المجموعات، القرعة والنتائج",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#04060d",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ar" dir="rtl" className={`${cairo.variable} ${teko.variable} ${lalezar.variable}`}>
      <body>
        <div className="stadium-bg">
          <div className="floodlight fl1" />
          <div className="floodlight fl2" />
          <div className="pitch-lines" />
        </div>
        <Spotlight />
        {children}
      </body>
    </html>
  );
}
