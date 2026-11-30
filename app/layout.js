import "./globals.css";
import Spotlight from "../components/Spotlight";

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
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&family=Teko:wght@500;600;700&family=Lalezar&display=swap"
          rel="stylesheet"
        />
      </head>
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
