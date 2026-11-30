// شعار الفريق: صورة إن وُجدت، وإلا دائرة بالحرف الأول من الاسم
export default function TeamLogo({ team, size = 28, className = "" }) {
  const dim = { width: size, height: size };
  if (team?.logo) {
    return (
      <img
        src={team.logo}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        draggable={false}
        className={`team-logo shrink-0 object-contain ${className}`}
        style={dim}
      />
    );
  }
  const ch = (team?.name || "").trim()[0] || "★";
  return (
    <span
      aria-hidden
      className={`team-logo-fallback shrink-0 inline-flex items-center justify-center rounded-full font-brand ${className}`}
      style={{ ...dim, fontSize: Math.max(10, size * 0.5) }}
    >
      {ch}
    </span>
  );
}
