"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const BOTTOM = [
  { href: "/", icon: "🏠", label: "الرئيسية" },
  { href: "/live", icon: "📺", label: "المباشر" },
  { href: "/stars", icon: "🃏", label: "النجوم" },
  { href: "/calculator", icon: "🧮", label: "التأهل" },
  { href: "/admin", icon: "⚙️", label: "التحكم" },
];

const TOP = [
  { href: "/?tab=standings", label: "الترتيب" },
  { href: "/?tab=groups", label: "المجموعات" },
  { href: "/?tab=bracket", label: "خروج المغلوب" },
  { href: "/live", label: "📺 المباشر", match: "/live" },
  { href: "/stars", label: "🃏 النجوم", match: "/stars" },
  { href: "/calculator", label: "🧮 التأهل", match: "/calculator" },
];

export default function Nav({ leagueName = "دوري الأبطال" }) {
  const path = usePathname() || "/";
  const isActive = (href) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <>
      <header className="sm:sticky top-0 z-30 border-b border-gold/10 bg-[#04060d]/90 sm:bg-[#04060d]/80 sm:backdrop-blur-md pt-[env(safe-area-inset-top)]">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2">
            <svg width="26" height="26" viewBox="0 0 24 24" className="crest-star">
              <path
                fill="url(#g1)"
                d="M12 1.5l2.9 6.26 6.9.86-5.1 4.78 1.45 6.8L12 16.9l-6.15 3.3 1.45-6.8-5.1-4.78 6.9-.86L12 1.5z"
              />
              <defs>
                <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f6e2a0" />
                  <stop offset="100%" stopColor="#a9812a" />
                </linearGradient>
              </defs>
            </svg>
            <span className="font-brand text-xl sm:text-2xl tracking-wide gold-text">{leagueName}</span>
          </Link>

          <nav className="hidden sm:flex items-center gap-1 text-sm">
            {TOP.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={`px-3 py-2 rounded-lg transition whitespace-nowrap ${l.match && isActive(l.match) ? "bg-gold/15 text-gold2" : "hover:bg-white/5"}`}
              >
                {l.label}
              </Link>
            ))}
            <Link
              href="/admin"
              className={`px-3 py-2 rounded-lg border border-gold/40 text-gold2 font-semibold whitespace-nowrap transition ${isActive("/admin") ? "bg-gold/20" : "hover:bg-gold/10"}`}
            >
              لوحة التحكم
            </Link>
          </nav>
        </div>
      </header>

      {/* شريط سفلي عائم للهاتف: وصول بإبهام واحد لكل الصفحات */}
      <nav
        aria-label="التنقل"
        className="sm:hidden fixed inset-x-2.5 z-[60] bottom-[calc(8px+env(safe-area-inset-bottom))] rounded-2xl border border-gold/25 bg-[#080c1e]/92 backdrop-blur-xl shadow-[0_10px_40px_rgba(0,0,0,.6)] grid grid-cols-5 p-1"
      >
        {BOTTOM.map((l) => {
          const on = isActive(l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={on ? "page" : undefined}
              className={`relative flex flex-col items-center gap-0.5 py-2 rounded-xl text-[10px] font-bold transition active:scale-90 ${on ? "bg-gold/15 text-gold2" : "text-white/55"}`}
            >
              <span className={`text-xl leading-none transition-transform ${on ? "-translate-y-0.5 scale-110" : ""}`}>{l.icon}</span>
              {l.label}
              {on && <span className="absolute top-0.5 w-5 h-0.5 rounded-full bg-gold shadow-[0_0_8px_#d4af37]" />}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
