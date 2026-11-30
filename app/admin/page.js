"use client";
import { useEffect, useRef, useState } from "react";
import Nav from "../../components/Nav";
import Confetti from "../../components/Confetti";
import TeamLogo from "../../components/TeamLogo";
import LogoPicker from "../../components/LogoPicker";
import { PageSkeleton } from "../../components/Skeleton";
import { playAlarm, primeAudio } from "../../lib/alarm";
import { useLeagueData, callApi } from "../../lib/useLeagueData";
import { computeStandings, computeTopScorers, findVenueConflict } from "../../lib/logic";


/* ---------------- النسخ الاحتياطي: تنزيل / استعادة ---------------- */
const BACKUP_TS_KEY = "cl_last_backup";
function readLastBackup() {
  try {
    return Number(localStorage.getItem(BACKUP_TS_KEY)) || 0;
  } catch {
    return 0;
  }
}
async function downloadBackup({ sounds = false } = {}) {
  const res = await fetch(`/api/backup${sounds ? "?sounds=1" : ""}`, { cache: "no-store" });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error || "تعذر إنشاء النسخة");
  }
  const blob = await res.blob();
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const name = `league-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.json`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  try {
    localStorage.setItem(BACKUP_TS_KEY, String(Date.now()));
  } catch {}
  return name;
}

export default function AdminPage() {
  const [authState, setAuthState] = useState("checking"); // checking | out | in

  useEffect(() => {
    fetch("/api/auth/check")
      .then((r) => r.json())
      .then((j) => setAuthState(j.authed ? "in" : "out"))
      .catch(() => setAuthState("out"));
  }, []);

  if (authState === "checking") {
    return (
      <>
        <Nav />
        <main className="max-w-6xl mx-auto px-4 pb-28 pt-6">
          <PageSkeleton />
        </main>
      </>
    );
  }

  if (authState === "out") {
    return <LoginView onLoggedIn={() => setAuthState("in")} />;
  }

  return <Dashboard onLoggedOut={() => setAuthState("out")} />;
}

/* ==================== تسجيل الدخول ==================== */
function LoginView({ onLoggedIn }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await callApi("/api/auth/login", "POST", { password });
      onLoggedIn();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Nav />
      <main className="max-w-md mx-auto px-4 py-20">
        <div className="glass-card rounded-2xl p-8">
          <h1 className="font-display text-3xl gold-text mb-1">لوحة التحكم</h1>
          <p className="text-white/50 text-sm mb-6">هذه اللوحة مخصصة للمشرف فقط</p>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm text-white/60 mb-1">كلمة السر</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg bg-black/30 border border-white/10 px-4 py-3 outline-none focus:border-gold/50"
                placeholder="••••••••"
                autoFocus
              />
            </div>
            {error && <p className="text-red-400 text-sm">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-lg bg-gold/90 text-black font-bold hover:bg-gold2 transition disabled:opacity-50"
            >
              {loading ? "جارِ الدخول..." : "دخول"}
            </button>
          </form>
        </div>
      </main>
    </>
  );
}

/* ==================== لوحة التحكم ==================== */
const TABS = [
  { id: "matches", icon: "⚽", label: "المباريات" },
  { id: "knockout", icon: "🏆", label: "خروج المغلوب" },
  { id: "teams", icon: "🛡️", label: "الفرق" },
  { id: "players", icon: "👥", label: "اللاعبون" },
  { id: "groups", icon: "🎲", label: "المجموعات والقرعة" },
  { id: "awards", icon: "🎖️", label: "الهدافون والجوائز" },
  { id: "settings", icon: "⚙️", label: "الإعدادات" },
  { id: "archive", icon: "🗄️", label: "الأرشيف" },
];

function Dashboard({ onLoggedOut }) {
  const { data, loading, error, refresh } = useLeagueData();
  const [tab, setTabRaw] = useState("matches");
  useEffect(() => {
    try {
      const t = sessionStorage.getItem("cl_admin_tab");
      if (t && TABS.some((x) => x.id === t)) setTabRaw(t);
    } catch {}
  }, []);
  const setTab = (t) => {
    setTabRaw(t);
    try {
      sessionStorage.setItem("cl_admin_tab", t);
    } catch {}
  };
  const [msg, setMsg] = useState(null);
  const [celebrateTick, setCelebrateTick] = useState(0);

  function flash(text, isError = false) {
    setMsg({ text, isError });
    setTimeout(() => setMsg(null), 3500);
  }

  function celebrate() {
    setCelebrateTick((t) => t + 1);
  }

  async function handleLogout() {
    await callApi("/api/auth/logout", "POST", {});
    onLoggedOut();
  }

  if (loading) {
    return (
      <>
        <Nav />
        <main className="max-w-6xl mx-auto px-4 pb-28 pt-6">
          <PageSkeleton />
        </main>
      </>
    );
  }
  if (!data) {
    return (
      <>
        <Nav />
        <main className="max-w-6xl mx-auto px-4 py-24 text-center text-white/60">تعذر تحميل البيانات</main>
      </>
    );
  }

  return (
    <>
      <Confetti trigger={celebrateTick} />
      <Nav leagueName={data.settings?.leagueName} />
      <main className="max-w-6xl mx-auto px-2.5 sm:px-4 pb-28">
        <div className="flex items-center justify-between pt-4 sm:pt-8 pb-3 sm:pb-6">
          <h1 className="font-display text-2xl sm:text-4xl gold-text">لوحة التحكم</h1>
          <button onClick={handleLogout} className="text-sm px-4 py-2 rounded-lg border border-white/15 hover:bg-white/5 transition">
            تسجيل الخروج
          </button>
        </div>

        {msg && (
          <div role="status" className={`fixed inset-x-3 bottom-24 sm:bottom-6 z-[90] mx-auto max-w-md rounded-xl px-4 py-3 text-sm pop-in shadow-2xl backdrop-blur ${msg.isError ? "bg-red-950/95 text-red-200 border border-red-500/40" : "bg-emerald-950/95 text-emerald-200 border border-emerald-500/40"}`}>
            {msg.text}
          </div>
        )}

        <div className="sticky top-0 sm:top-[60px] z-20 -mx-2.5 sm:mx-0 px-2.5 sm:px-0 py-2 mb-4 bg-[#04060d]/92 backdrop-blur-md">
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar snap-x">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`snap-start shrink-0 flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-bold transition active:scale-95 ${tab === t.id ? "bg-gold text-black shadow-[0_0_18px_rgba(212,175,55,.35)]" : "glass-card text-white/70"}`}
              >
                <span>{t.icon}</span>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div key={tab} className="tab-transition">
          {tab === "settings" && <SettingsTab data={data} refresh={refresh} flash={flash} />}
          {tab === "teams" && <TeamsTab data={data} refresh={refresh} flash={flash} />}
          {tab === "players" && <PlayersTab data={data} refresh={refresh} flash={flash} />}
          {tab === "groups" && <GroupsTab data={data} refresh={refresh} flash={flash} />}
          {tab === "matches" && <MatchesTab data={data} refresh={refresh} flash={flash} celebrate={celebrate} />}
          {tab === "knockout" && <KnockoutTab data={data} refresh={refresh} flash={flash} celebrate={celebrate} />}
          {tab === "awards" && <AwardsTab data={data} refresh={refresh} flash={flash} />}
          {tab === "archive" && <ArchiveTab data={data} refresh={refresh} flash={flash} />}
        </div>

        <div className="mt-14 pt-6 border-t border-white/10">
          <button
            onClick={async () => {
              if (!confirm("سيتم حذف كل الفرق والمجموعات والمباريات نهائيًا (سيبقى أرشيف المواسم السابقة كما هو). سيُنزَّل ملف نسخة احتياطية تلقائيًا قبل الحذف. متأكد؟")) return;
              try {
                await downloadBackup();
              } catch (e) {
                if (!confirm(`تعذر تنزيل نسخة احتياطية تلقائية (${e.message}). المتابعة بدونها؟`)) return;
              }
              await callApi("/api/reset", "POST", {});
              await refresh();
              flash("تمت إعادة ضبط الدوري بالكامل");
            }}
            className="text-sm px-4 py-2 rounded-lg border border-red-500/40 text-red-300 hover:bg-red-500/10 transition"
          >
            إعادة ضبط الدوري بالكامل (حذف كل شيء عدا الأرشيف)
          </button>
        </div>
      </main>
    </>
  );
}

/* ---------------- الإعدادات ---------------- */
function SettingsTab({ data, refresh, flash }) {
  const [leagueName, setLeagueName] = useState(data.settings?.leagueName || "");
  const [season, setSeason] = useState(data.settings?.season || "");
  const [championTeamId, setChampionTeamId] = useState(data.settings?.championTeamId || "");

  async function save() {
    try {
      await callApi("/api/data", "PUT", { leagueName, season });
      await refresh();
      flash("تم حفظ الإعدادات");
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function saveChampion() {
    try {
      await callApi("/api/data", "PUT", { championTeamId: championTeamId || null });
      await refresh();
      flash(championTeamId ? "🏆 تم تتويج الفريق البطل! ستظهر صفحة الاحتفال للزوار" : "تم إلغاء تتويج البطل");
    } catch (e) {
      flash(e.message, true);
    }
  }

  return (
    <div className="space-y-6">
      <div className="glass-card rounded-2xl p-4 sm:p-6 max-w-lg">
        <h2 className="font-display text-xl sm:text-2xl text-gold2 mb-4">إعدادات الدوري</h2>
        <div className="space-y-4">
          <div>
            <label className="block text-sm text-white/60 mb-1">اسم الدوري</label>
            <input value={leagueName} onChange={(e) => setLeagueName(e.target.value)} className="w-full rounded-lg bg-black/30 border border-white/10 px-4 py-2.5 outline-none focus:border-gold/50" />
          </div>
          <div>
            <label className="block text-sm text-white/60 mb-1">الموسم</label>
            <input value={season} onChange={(e) => setSeason(e.target.value)} className="w-full rounded-lg bg-black/30 border border-white/10 px-4 py-2.5 outline-none focus:border-gold/50" />
          </div>
          <button onClick={save} className="px-5 py-2.5 rounded-lg bg-gold/90 text-black font-semibold hover:bg-gold2 transition">
            حفظ
          </button>
        </div>
      </div>

      <div className="glass-card rounded-2xl p-4 sm:p-6 max-w-lg">
        <h2 className="font-display text-xl sm:text-2xl text-gold2 mb-2">🏆 تتويج بطل الموسم</h2>
        <p className="text-white/50 text-sm mb-4">
          عند تحديد الفريق البطل، تظهر للزوار صفحة احتفالية خاصة أعلى الموقع. ألغِ الاختيار لإخفائها.
        </p>
        <div className="flex flex-wrap gap-3">
          <select value={championTeamId} onChange={(e) => setChampionTeamId(e.target.value)} className="flex-1 min-w-[180px] rounded-lg bg-black/30 border border-white/10 px-4 py-2.5 outline-none focus:border-gold/50">
            <option value="">— لا يوجد بطل بعد —</option>
            {data.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button onClick={saveChampion} className="px-5 py-2.5 rounded-lg bg-gold/90 text-black font-semibold hover:bg-gold2 transition">
            حفظ
          </button>
        </div>
      </div>

      <Collapse title="النسخ الاحتياطي" icon="💾" className="max-w-lg">
        <BackupManager data={data} refresh={refresh} flash={flash} />
      </Collapse>

      <Collapse title="مقاطع صوتية مخصّصة" icon="🎙️" className="max-w-2xl">
        <SoundClipsManager data={data} refresh={refresh} flash={flash} />
      </Collapse>
    </div>
  );
}

/* نسخ احتياطي: تنزيل ملف JSON، استعادة من ملف، واستعادة لقطات تلقائية أُخذت قبل العمليات الخطرة */
function BackupManager({ data, refresh, flash }) {
  const [busy, setBusy] = useState(false);
  const [withSounds, setWithSounds] = useState(false);
  const [snaps, setSnaps] = useState([]);
  const [last, setLast] = useState(0);
  const fileRef = useRef(null);

  async function loadSnaps() {
    try {
      const res = await fetch("/api/backup/snapshots", { cache: "no-store" });
      if (res.ok) setSnaps(await res.json());
    } catch {}
  }
  useEffect(() => {
    setLast(readLastBackup());
    loadSnaps();
  }, []);

  async function doDownload() {
    setBusy(true);
    try {
      const name = await downloadBackup({ sounds: withSounds });
      setLast(Date.now());
      flash(`تم تنزيل النسخة: ${name}`);
    } catch (e) {
      flash(e.message, true);
    }
    setBusy(false);
  }

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const raw = JSON.parse(await file.text());
      const d = raw?.data || raw;
      if (!Array.isArray(d?.teams) || !Array.isArray(d?.groups) || !Array.isArray(d?.matches)) {
        throw new Error("هذا ليس ملف نسخة احتياطية صالحًا");
      }
      const when = raw?.exportedAt ? new Date(raw.exportedAt).toLocaleString("ar") : "غير معروف";
      if (!confirm(`استعادة النسخة؟\nتاريخها: ${when}\nفرق: ${d.teams.length} · مباريات: ${d.matches.length}\n\nسيتم استبدال بيانات الدوري الحالية بالكامل (وتُحفظ لقطة تلقائية للحالة الحالية قبل ذلك).`)) {
        setBusy(false);
        return;
      }
      await callApi("/api/backup/restore", "POST", { backup: raw });
      await refresh();
      await loadSnaps();
      flash("✅ تمت استعادة النسخة الاحتياطية");
    } catch (err) {
      flash(err.message || "تعذرت الاستعادة", true);
    }
    setBusy(false);
  }

  async function restoreSnap(s) {
    if (!confirm(`استعادة لقطة «${s.label}» (${new Date(s.t).toLocaleString("ar")})؟\nسيتم استبدال البيانات الحالية.`)) return;
    setBusy(true);
    try {
      await callApi("/api/backup/restore-snapshot", "POST", { id: s.id });
      await refresh();
      await loadSnaps();
      flash("✅ تمت استعادة اللقطة");
    } catch (err) {
      flash(err.message, true);
    }
    setBusy(false);
  }

  const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
  const stale = last === 0 || days >= 7;

  return (
    <div>
      <p className="text-white/50 text-sm mb-3">
        نزّل نسخة من كل بيانات الدوري (فرق، مجموعات، مباريات، أحداث، أرشيف) واحتفظ بها على جهازك. يمكنك استعادتها في أي وقت.
      </p>
      <p className={`text-xs mb-3 ${stale ? "text-amber-300" : "text-green-300/80"}`}>
        {last === 0 ? "⚠️ لم تنزّل نسخة من هذا الجهاز بعد." : days === 0 ? "✅ آخر نسخة من هذا الجهاز: اليوم." : `${stale ? "⚠️ " : ""}آخر نسخة من هذا الجهاز: قبل ${days} يوم.`}
      </p>
      <label className="flex items-center gap-2 text-xs text-white/50 mb-3">
        <input type="checkbox" checked={withSounds} onChange={(e) => setWithSounds(e.target.checked)} />
        تضمين المقاطع الصوتية (قد يكبر الملف؛ إن تجاوز نحو 4 ميجابايت فلن تنجح استعادته)
      </label>
      <div className="flex flex-wrap gap-2">
        <button onClick={doDownload} disabled={busy} className="px-4 py-2.5 rounded-lg bg-gold/90 text-black font-semibold hover:bg-gold2 transition disabled:opacity-40">
          ⬇️ تنزيل نسخة JSON
        </button>
        <button onClick={() => fileRef.current?.click()} disabled={busy} className="px-4 py-2.5 rounded-lg border border-gold/40 text-gold2 hover:bg-gold/10 transition disabled:opacity-40">
          ⬆️ استعادة من ملف
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" onChange={onFile} className="hidden" />
      </div>

      <div className="mt-5 pt-4 border-t border-white/10">
        <p className="text-sm text-white/70 mb-2">🕘 لقطات تلقائية (تُؤخذ قبل الحذف/القرعة/الأرشفة/الاستعادة)</p>
        {snaps.length === 0 ? (
          <p className="text-xs text-white/30">لا لقطات بعد.</p>
        ) : (
          <div className="space-y-2">
            {snaps.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs">
                <span className="min-w-0">
                  <span className="block text-white/80 truncate">{s.label}</span>
                  <span className="block text-white/35">{new Date(s.t).toLocaleString("ar")} · {s.teams} فريق · {s.matches} مباراة</span>
                </span>
                <button onClick={() => restoreSnap(s)} disabled={busy} className="shrink-0 px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-300 hover:bg-amber-500/10 disabled:opacity-40">
                  استعادة
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* رفع مقاطع صوتية مخصّصة (هدف / تصدٍّ / إنذار / طرد) تحل محل الصوت الاصطناعي تلقائيًا */
const SOUND_EVENT_TYPES = [
  { id: "goal", label: "⚽ هدف", color: "gold" },
  { id: "save", label: "🧤 تصدي حارس", color: "blue" },
  { id: "yellow", label: "🟨 إنذار", color: "yellow" },
  { id: "red", label: "🟥 طرد", color: "red" },
  { id: "fulltime", label: "⏰ نهاية الوقت", color: "gold" },
];

function SoundClipsManager({ data, refresh, flash }) {
  const soundClips = data.settings?.soundClips || {};
  const [uploading, setUploading] = useState(null);

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("تعذر قراءة الملف"));
      reader.readAsDataURL(file);
    });
  }

  async function uploadClip(type, file) {
    if (!file) return;
    // سقف آمن يتوافق مع حد الخادم (2 ميجابايت بعد الترميز) — كافٍ جدًا لمقطع أقل من 10 ثوانٍ
    if (file.size > 1.4 * 1024 * 1024) {
      flash("الملف كبير — يُفضَّل مقطع أقصر (أقل من 10 ثوانٍ) أو بجودة أقل", true);
      return;
    }
    setUploading(type);
    try {
      const dataUrl = await fileToDataUrl(file);
      await callApi("/api/sounds/save", "POST", { type, dataUrl });
      await refresh();
      flash("🎧 تم حفظ المقطع الصوتي بنجاح");
    } catch (e) {
      flash(e.message, true);
    } finally {
      setUploading(null);
    }
  }

  async function removeClip(type) {
    try {
      await callApi(`/api/sounds/${type}`, "DELETE");
      await refresh();
      flash("تم حذف المقطع");
    } catch (e) {
      flash(e.message, true);
    }
  }

  function preview(url) {
    const audio = new Audio(url);
    audio.play().catch(() => flash("تعذر تشغيل المعاينة", true));
  }

  return (
    <div>
      <p className="text-white/50 text-sm mb-5">
        ارفع مقطعك الصوتي الخاص لكل نوع حدث — بمجرد تسجيل هدف أو تصدٍّ أو بطاقة في أي مباراة مباشرة،
        سيُشغَّل مقطعك تلقائيًا للزوار. وبدون مقطع لا يُسمع أي صوت.
      </p>
      <div className="grid sm:grid-cols-2 gap-4">
        {SOUND_EVENT_TYPES.map((t) => {
          const url = soundClips[t.id];
          return (
            <div key={t.id} className="rounded-xl border border-white/10 p-4">
              <p className="text-sm font-semibold mb-2">{t.label}</p>
              {url ? (
                <div className="flex items-center gap-2 mb-2">
                  <button onClick={() => preview(url)} className="text-xs px-2.5 py-1.5 rounded bg-green-500/20 text-green-300 border border-green-500/40 hover:bg-green-500/30">
                    ▶️ تجربة
                  </button>
                  <button onClick={() => removeClip(t.id)} className="text-xs px-2.5 py-1.5 rounded border border-red-500/40 text-red-300 hover:bg-red-500/10">
                    حذف
                  </button>
                  <span className="text-[11px] text-white/30">مرفوع ✓</span>
                </div>
              ) : (
                <p className="text-[11px] text-white/30 mb-2">لا يوجد مقطع مخصّص — لن يُسمع صوت لهذا الحدث.</p>
              )}
              <label className="block">
                <span className="text-[11px] text-gold2/80 cursor-pointer hover:text-gold2">
                  {uploading === t.id ? "⏳ جارِ الرفع..." : "📤 رفع / استبدال ملف"}
                </span>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  disabled={uploading === t.id}
                  onChange={(e) => uploadClip(t.id, e.target.files?.[0])}
                />
              </label>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- الفرق ---------------- */
function TeamsTab({ data, refresh, flash }) {
  const [name, setName] = useState("");
  const [group, setGroup] = useState("");
  const [logo, setLogo] = useState("");

  async function addTeam() {
    if (!name.trim()) return;
    try {
      await callApi("/api/teams", "POST", { name, group: group || null, logo });
      setName("");
      setLogo("");
      await refresh();
      flash("تمت إضافة الفريق");
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function updateTeam(id, patch) {
    try {
      await callApi(`/api/teams/${id}`, "PUT", patch);
      await refresh();
      if ("logo" in patch) flash(patch.logo ? "🛡️ تم حفظ الشعار" : "تمت إزالة الشعار");
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function deleteTeam(id) {
    if (!confirm("حذف هذا الفريق نهائيًا؟")) return;
    try {
      await callApi(`/api/teams/${id}`, "DELETE");
      await refresh();
      flash("تم حذف الفريق");
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function recalc() {
    try {
      await callApi("/api/recalc", "POST", {});
      await refresh();
      flash("تم تحديث الإحصائيات تلقائيًا من نتائج المباريات");
    } catch (e) {
      flash(e.message, true);
    }
  }

  return (
    <div className="space-y-4">
      <Collapse title="إضافة فريق جديد" icon="➕" defaultOpen={data.teams.length === 0}>
        <div className="flex items-start gap-3 flex-wrap">
          <LogoPicker value={logo} name={name} onChange={setLogo} size={64} />
          <div className="flex-1 min-w-[200px] space-y-2">
            <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addTeam()} placeholder="اسم الفريق" className="w-full rounded-xl bg-black/30 border border-white/10 px-4 py-3 outline-none focus:border-gold/50" />
            <div className="flex gap-2">
              <select value={group} onChange={(e) => setGroup(e.target.value)} className="flex-1 rounded-xl bg-black/30 border border-white/10 px-3 py-3 outline-none focus:border-gold/50">
                <option value="">بدون مجموعة</option>
                {data.groups.map((g) => (
                  <option key={g.id} value={g.id}>المجموعة {g.name}</option>
                ))}
              </select>
              <button onClick={addTeam} className="px-6 py-3 rounded-xl bg-gold text-black font-bold active:scale-95 transition">إضافة</button>
            </div>
          </div>
        </div>
        <p className="text-[11px] text-white/35 mt-3">اضغط على المربع المنقّط لرفع الشعار — يُضبط تلقائيًا ويمكنك تحريكه وتكبيره قبل الحفظ.</p>
      </Collapse>

      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="font-display text-xl sm:text-2xl text-gold2">كل الفرق ({data.teams.length})</h2>
        <button onClick={recalc} className="text-xs px-3 py-2 rounded-lg border border-gold/40 text-gold2 hover:bg-gold/10 transition">
          تحديث النقاط من النتائج
        </button>
      </div>

      {data.teams.length === 0 ? (
        <p className="text-white/40 text-sm">لا يوجد فرق بعد.</p>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {data.teams.map((t) => (
            <TeamCard key={t.id} team={t} groups={data.groups} updateTeam={updateTeam} deleteTeam={deleteTeam} />
          ))}
        </div>
      )}
    </div>
  );
}

function TeamCard({ team: t, groups, updateTeam, deleteTeam }) {
  const [open, setOpen] = useState(false);
  const fields = [["played", "لعب"], ["won", "فوز"], ["drawn", "تعادل"], ["lost", "خسارة"], ["gf", "له"], ["ga", "عليه"], ["points", "نقاط"]];
  return (
    <div className="glass-card rounded-2xl p-3 sm:p-4">
      <div className="flex items-center gap-3">
        <LogoPicker team={t} size={52} onChange={(url) => updateTeam(t.id, { logo: url })} />
        <div className="flex-1 min-w-0 space-y-1.5">
          <input
            key={t.name}
            defaultValue={t.name}
            onBlur={(e) => e.target.value.trim() && e.target.value !== t.name && updateTeam(t.id, { name: e.target.value })}
            className="w-full bg-transparent font-brand text-xl border-b border-transparent focus:border-gold/50 outline-none"
          />
          <select value={t.group || ""} onChange={(e) => updateTeam(t.id, { group: e.target.value || null })} className="w-full bg-black/30 border border-white/10 rounded-lg px-2 py-1.5 text-xs">
            <option value="">بدون مجموعة</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>المجموعة {g.name}</option>
            ))}
          </select>
        </div>
        <div className="text-center shrink-0">
          <p className="font-display text-3xl text-gold2 leading-none">{t.points}</p>
          <p className="text-[10px] text-white/40">نقاط</p>
        </div>
      </div>
      <div className="flex items-center justify-between mt-3">
        <button onClick={() => setOpen((v) => !v)} className="text-xs px-3 py-1.5 rounded-lg border border-white/15 text-white/70 active:scale-95 transition">
          {open ? "▴ إخفاء الأرقام" : "✏️ تعديل الأرقام"}
        </button>
        <button onClick={() => deleteTeam(t.id)} className="text-red-400/70 hover:text-red-400 text-xs">حذف الفريق</button>
      </div>
      {open && (
        <div className="grid grid-cols-2 gap-2 mt-3 pop-in">
          {fields.map(([k, l]) => (
            <div key={k} className="flex items-center justify-between gap-2 rounded-xl bg-black/20 px-2 py-1.5">
              <span className="text-xs text-white/60">{l}</span>
              <Stepper value={t[k]} onCommit={(n) => updateTeam(t.id, { [k]: n })} tone={k === "points" ? "text-gold2" : ""} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- المجموعات والقرعة ---------------- */
function GroupsTab({ data, refresh, flash }) {
  const [name, setName] = useState("");
  const [doubleRound, setDoubleRound] = useState(true);

  async function addGroup() {
    if (!name.trim()) return;
    try {
      await callApi("/api/groups", "POST", { name });
      setName("");
      await refresh();
      flash("تمت إضافة المجموعة");
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function deleteGroup(id) {
    if (!confirm("حذف هذه المجموعة؟ (ستبقى الفرق لكن بدون مجموعة)")) return;
    try {
      await callApi(`/api/groups/${id}`, "DELETE");
      await refresh();
      flash("تم حذف المجموعة");
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function runDraw() {
    if (!confirm("ستُعاد قرعة توزيع الفرق على المجموعات عشوائيًا، وستُحذف مباريات المجموعات الحالية وتُنشأ من جديد. متابعة؟")) return;
    try {
      await callApi("/api/draw/groups", "POST", { doubleRound, generateMatches: true });
      await refresh();
      flash("تمت القرعة بنجاح وتوليد جدول المباريات");
    } catch (e) {
      flash(e.message, true);
    }
  }

  return (
    <div className="space-y-6">
      <div className="glass-card rounded-2xl p-4 sm:p-6">
        <h2 className="font-display text-xl sm:text-2xl text-gold2 mb-4">إنشاء مجموعة</h2>
        <div className="flex flex-wrap gap-3">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: أ  أو  A" className="flex-1 min-w-[160px] rounded-lg bg-black/30 border border-white/10 px-4 py-2.5 outline-none focus:border-gold/50" />
          <button onClick={addGroup} className="px-5 py-2.5 rounded-lg bg-gold/90 text-black font-semibold hover:bg-gold2 transition">إضافة مجموعة</button>
        </div>
      </div>

      <div className="glass-card rounded-2xl p-4 sm:p-6">
        <h2 className="font-display text-xl sm:text-2xl text-gold2 mb-4">المجموعات ({data.groups.length})</h2>
        {data.groups.length === 0 ? (
          <p className="text-white/40 text-sm">لا توجد مجموعات بعد.</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {data.groups.map((g) => {
              const teams = data.teams.filter((t) => t.group === g.id);
              return (
                <div key={g.id} className="rounded-xl border border-white/10 p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-display text-xl text-gold2">المجموعة {g.name}</span>
                    <button onClick={() => deleteGroup(g.id)} className="text-red-400/70 hover:text-red-400 text-xs">حذف</button>
                  </div>
                  {teams.length === 0 ? (
                    <p className="text-white/30 text-xs">لا فرق بعد</p>
                  ) : (
                    <ul className="text-sm text-white/70 space-y-1">
                      {teams.map((t) => <li key={t.id}>{t.name}</li>)}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="glass-card rounded-2xl p-4 sm:p-6">
        <h2 className="font-display text-xl sm:text-2xl text-gold2 mb-3">قرعة توزيع المجموعات</h2>
        <p className="text-white/50 text-sm mb-4">توزّع كل الفرق عشوائيًا وبالتساوي على المجموعات الموجودة، وتُولّد جدول مباريات كل مجموعة تلقائيًا.</p>
        <label className="flex items-center gap-2 text-sm text-white/70 mb-4">
          <input type="checkbox" checked={doubleRound} onChange={(e) => setDoubleRound(e.target.checked)} />
          ذهاب وإياب (كل فريقين يلتقيان مرتين)
        </label>
        <button onClick={runDraw} className="px-5 py-2.5 rounded-lg bg-gold/90 text-black font-semibold hover:bg-gold2 transition">إجراء القرعة الآن</button>
      </div>
    </div>
  );
}

/* ---------------- مباريات المجموعات ---------------- */
function MatchesTab({ data, refresh, flash, celebrate }) {
  const teamById = Object.fromEntries(data.teams.map((t) => [t.id, t]));
  const groupMatches = data.matches.filter((m) => m.stage === "group");
  const [filter, setFilter] = useState("all");
  const pass = (m) =>
    filter === "all" ||
    (filter === "live" && m.clock?.running) ||
    (filter === "todo" && !m.played && !m.clock?.running) ||
    (filter === "done" && m.played && !m.clock?.running);

  async function saveScore(m, scoreA, scoreB) {
    const played = scoreA !== "" && scoreB !== "";
    try {
      await callApi(`/api/matches/${m.id}`, "PUT", {
        scoreA: scoreA === "" ? null : Number(scoreA),
        scoreB: scoreB === "" ? null : Number(scoreB),
        played,
      });
      await refresh();
      if (played) celebrate?.();
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function saveDateTime(matchId, date, time, venue) {
    try {
      await callApi(`/api/matches/${matchId}`, "PUT", { date, time, venue });
      const conflict = findVenueConflict(data.matches, { id: matchId, date, time, venue });
      await refresh();
      if (conflict) {
        const a = teamById[conflict.teamA]?.name || "؟";
        const b = teamById[conflict.teamB]?.name || "؟";
        flash(`⚠️ تعارض مواعيد: نفس الملعب والوقت محجوز أيضًا لمباراة ${a} ضد ${b}`, true);
      }
    } catch (e) {
      flash(e.message, true);
    }
  }

  // طلب واحد فقط يحفظ الأهداف والملاحظات وأفضل لاعب والتشكيلة معًا
  // (بدل 4 طلبات منفصلة كانت تتسابق وتمحو تعديلات بعضها البعض)
  async function saveDetails(matchId, patch, msg) {
    try {
      await callApi(`/api/matches/${matchId}`, "PUT", patch);
      await refresh();
      flash(msg || "تم حفظ تفاصيل المباراة");
    } catch (e) {
      flash(e.message, true);
    }
  }

  // بدون رسالة تأكيد في كل مرة (تُستخدم بكثرة عند بدء/إيقاف ساعة المباراة)
  async function saveClock(matchId, clock) {
    try {
      await callApi(`/api/matches/${matchId}`, "PUT", { clock });
      await refresh();
    } catch (e) {
      flash(e.message, true);
    }
  }


  async function deleteMatch(id) {
    if (!confirm("حذف هذه المباراة؟")) return;
    try {
      await callApi(`/api/matches/${id}`, "DELETE");
      await refresh();
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function addManualMatch(groupId, teamAId, teamBId, resetFn) {
    if (!teamAId || !teamBId || teamAId === teamBId) {
      flash("اختر فريقين مختلفين", true);
      return;
    }
    try {
      await callApi("/api/matches", "POST", { stage: "group", group: groupId, teamA: teamAId, teamB: teamBId });
      resetFn();
      await refresh();
      flash("تمت إضافة المباراة يدويًا");
    } catch (e) {
      flash(e.message, true);
    }
  }

  if (data.groups.length === 0) {
    return <div className="glass-card rounded-2xl p-8 text-center text-white/50">أنشئ مجموعات أولًا من تبويب "المجموعات والقرعة" حتى تستطيع إضافة مباريات لها.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
        {[["all", "الكل"], ["live", "🔴 مباشر"], ["todo", "🕐 لم تبدأ"], ["done", "✅ انتهت"]].map(([id, l]) => (
          <button key={id} onClick={() => setFilter(id)} className={`shrink-0 px-3.5 py-2 rounded-full text-xs font-bold border transition active:scale-95 ${filter === id ? "bg-gold text-black border-gold" : "border-white/15 text-white/60"}`}>{l}</button>
        ))}
      </div>
      {data.groups.map((g) => {
        const matches = groupMatches.filter((m) => m.group === g.id).filter(pass);
        const groupTeams = data.teams.filter((t) => t.group === g.id);
        const table = computeStandings(data.teams, data.matches, g.id);
        return (
          <div key={g.id} className="glass-card rounded-2xl p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-xl sm:text-2xl text-gold2">المجموعة {g.name}</h2>
              <ShareStandingsButton leagueName={data.settings?.leagueName} groupName={g.name} table={table} />
            </div>
            <details className="mb-4">
            <summary className="cursor-pointer select-none text-sm text-gold2/80 mb-2">📊 جدول الترتيب</summary>
            <div className="overflow-x-auto mb-2">
              <table className="w-full text-xs min-w-[420px]">
                <thead>
                  <tr className="text-white/40">
                    <th className="text-right font-normal pb-2">الفريق</th>
                    <th className="pb-2">لعب</th>
                    <th className="pb-2">فوز</th>
                    <th className="pb-2">تعادل</th>
                    <th className="pb-2">خسارة</th>
                    <th className="pb-2">فارق</th>
                    <th className="pb-2">نقاط</th>
                  </tr>
                </thead>
                <tbody>
                  {table.map((t) => (
                    <tr key={t.id} className="border-t border-white/5">
                      <td className="py-1.5">{t.name}</td>
                      <td className="text-center">{t.played}</td>
                      <td className="text-center">{t.won}</td>
                      <td className="text-center">{t.drawn}</td>
                      <td className="text-center">{t.lost}</td>
                      <td className="text-center">{t.gf - t.ga}</td>
                      <td className="text-center text-gold2 font-display text-base">{t.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-[11px] text-white/30 mt-2">
                يُحدَّث هذا الجدول فورًا فور حفظ نتيجة أي مباراة أدناه.
              </p>
            </div>
            </details>

            <div className="space-y-2 mb-4">
              {matches.length === 0 ? (
                <p className="text-white/30 text-sm">لا مباريات في هذه المجموعة بعد.</p>
              ) : (
                matches.map((m) => (
                  <MatchRow
                    key={m.id}
                    match={m}
                    teamA={teamById[m.teamA]}
                    teamB={teamById[m.teamB]}
                    onSave={saveScore}
                    onDelete={deleteMatch}
                    onSaveDateTime={saveDateTime}
                    onSaveDetails={saveDetails}
                    onSaveClock={saveClock}
                  />
                ))
              )}
            </div>

            <ManualMatchForm teams={groupTeams} onAdd={(a, b, reset) => addManualMatch(g.id, a, b, reset)} />
          </div>
        );
      })}
    </div>
  );
}

/* زر مشاركة الترتيب عبر واتساب */
function ShareStandingsButton({ leagueName, groupName, table }) {
  function share() {
    const lines = table
      .slice(0, 8)
      .map((t, i) => `${i + 1}. ${t.name} — ${t.points} نقطة`)
      .join("\n");
    const text = `📊 ترتيب المجموعة ${groupName} — ${leagueName || "الدوري"}\n\n${lines}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
  }
  return (
    <button onClick={share} className="text-xs px-3 py-1.5 rounded-lg border border-green-500/40 text-green-300 hover:bg-green-500/10 transition flex items-center gap-1">
      📤 مشاركة عبر واتساب
    </button>
  );
}

/* نموذج إضافة مباراة يدويًا داخل مجموعة (تحكم كامل، بدل الاعتماد فقط على القرعة) */
function ManualMatchForm({ teams, onAdd }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");

  if (teams.length < 2) {
    return <p className="text-[11px] text-white/30">أضف فريقين على الأقل لهذه المجموعة لتتمكن من إضافة مباراة يدويًا.</p>;
  }

  return (
    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/10">
      <span className="text-xs text-white/50">إضافة مباراة يدويًا:</span>
      <select value={a} onChange={(e) => setA(e.target.value)} className="rounded-lg bg-black/30 border border-white/10 px-3 py-1.5 text-sm outline-none focus:border-gold/50">
        <option value="">الفريق الأول</option>
        {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <span className="text-white/30 text-sm">ضد</span>
      <select value={b} onChange={(e) => setB(e.target.value)} className="rounded-lg bg-black/30 border border-white/10 px-3 py-1.5 text-sm outline-none focus:border-gold/50">
        <option value="">الفريق الثاني</option>
        {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <button
        onClick={() => onAdd(a, b, () => { setA(""); setB(""); })}
        className="px-3 py-1.5 rounded-lg bg-gold/90 text-black text-sm font-semibold hover:bg-gold2 transition"
      >
        إضافة المباراة
      </button>
    </div>
  );
}

// صف مباراة مطوي افتراضيًا (سطر واحد)، يُفتح بضغطة، وتُفتح المباشرة تلقائيًا — يقصّر الصفحة كثيرًا
function MatchRow(props) {
  const { match, teamA, teamB } = props;
  const live = !!match.clock?.running;
  const [open, setOpen] = useState(live);
  useEffect(() => {
    if (live) setOpen(true);
  }, [live]);
  const hasScore = match.scoreA != null && match.scoreB != null;

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full text-start rounded-2xl border border-white/10 bg-black/20 px-3 py-3 mb-2 flex items-center gap-2 active:scale-[.99] transition hover:border-gold/40"
      >
        <TeamLogo team={teamA} size={28} />
        <span className="flex-1 min-w-0 truncate text-sm font-semibold">{teamA?.name || "—"}</span>
        <span className={`font-display text-xl tabular-nums px-1 ${match.played ? "text-gold2" : "text-white/30"}`} dir="ltr">{hasScore ? `${match.scoreA} - ${match.scoreB}` : "vs"}</span>
        <span className="flex-1 min-w-0 truncate text-sm font-semibold text-end">{teamB?.name || "—"}</span>
        <TeamLogo team={teamB} size={28} />
        <span className="text-xs">{match.played ? "✅" : "🕐"}</span>
        <span className="text-white/30">▾</span>
      </button>
    );
  }
  return (
    <div>
      {!live && (
        <button onClick={() => setOpen(false)} className="text-xs text-white/40 hover:text-white mb-1 px-1">▴ طيّ المباراة</button>
      )}
      <MatchRowFull {...props} />
    </div>
  );
}

function MatchRowFull({ match, teamA, teamB, onSave, onDelete, onSaveDateTime, onSaveDetails, onSaveClock, knockout, onSetWinner }) {
  const [a, setA] = useState(match.scoreA ?? "");
  const [b, setB] = useState(match.scoreB ?? "");
  useEffect(() => {
    setA(match.scoreA ?? "");
    setB(match.scoreB ?? "");
  }, [match.scoreA, match.scoreB]);
  const live = !!match.clock?.running;
  const num = (v) => (v === "" ? 0 : Number(v) || 0);
  function bump(side, d) {
    const na = side === "A" ? Math.max(0, num(a) + d) : num(a);
    const nb = side === "B" ? Math.max(0, num(b) + d) : num(b);
    setA(String(na));
    setB(String(nb));
    onSave(match, String(na), String(nb));
  }
  const isTie = knockout && match.played && match.scoreA != null && match.scoreA === match.scoreB;
  const scoreCls = "w-14 h-14 sm:w-28 sm:h-28 text-center text-3xl sm:text-7xl font-display text-gold2 bg-black/40 border-2 border-white/15 rounded-2xl outline-none focus:border-gold/60";
  const stepCls = "w-8 h-8 sm:w-10 sm:h-10 rounded-full border border-white/20 text-lg sm:text-xl text-white/70 hover:bg-white/10 active:scale-95 transition";
  return (
    <div className={`rounded-2xl sm:rounded-3xl border-2 p-2.5 sm:p-6 mb-4 sm:mb-5 ${live ? "live-ring border-red-500/60 bg-gradient-to-b from-red-950/30 to-transparent shadow-[0_0_35px_rgba(239,68,68,0.18)]" : "border-white/10 bg-black/20"}`}>
      <div className="flex items-center justify-between mb-4">
        <span className={`text-xs sm:text-sm px-3 py-1 rounded-full font-bold ${live ? "bg-red-500/20 text-red-300 animate-pulse" : match.played ? "bg-green-500/15 text-green-300" : "bg-white/10 text-white/50"}`}>
          {live ? "🔴 مباشر الآن" : match.played ? "✅ انتهت / مسجّلة" : "🕐 لم تبدأ بعد"}
        </span>
        <button onClick={() => onDelete(match.id)} className="text-red-400/60 hover:text-red-400 text-xs">🗑 حذف المباراة</button>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-6">
        <div className="text-center min-w-0">
          <TeamLogo team={teamA} size={48} className="mx-auto mb-1" />
          <p className="font-brand text-base sm:text-4xl text-white leading-tight break-words">{teamA?.name || "—"}</p>
          <div className="flex justify-center gap-2 mt-3">
            <button onClick={() => bump("A", -1)} className={stepCls}>−</button>
            <button onClick={() => bump("A", 1)} className={stepCls}>+</button>
          </div>
        </div>
        <div className="flex items-center gap-1 sm:gap-3">
          <input type="number" value={a} onChange={(e) => setA(e.target.value)} onBlur={() => onSave(match, a, b)} className={scoreCls} />
          <span className="text-3xl text-white/30">:</span>
          <input type="number" value={b} onChange={(e) => setB(e.target.value)} onBlur={() => onSave(match, a, b)} className={scoreCls} />
        </div>
        <div className="text-center min-w-0">
          <TeamLogo team={teamB} size={48} className="mx-auto mb-1" />
          <p className="font-brand text-base sm:text-4xl text-white leading-tight break-words">{teamB?.name || "—"}</p>
          <div className="flex justify-center gap-2 mt-3">
            <button onClick={() => bump("B", -1)} className={stepCls}>−</button>
            <button onClick={() => bump("B", 1)} className={stepCls}>+</button>
          </div>
        </div>
      </div>

      {onSaveClock && <MatchClockControls match={match} onSaveClock={onSaveClock} />}

      {isTie && (
        <div className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-200 flex items-center gap-2 flex-wrap">
          تعادل — حدّد المتأهل:
          <button onClick={() => onSetWinner(match, match.teamA)} className={`px-4 py-2 rounded-lg border ${match.winner === match.teamA ? "bg-gold/90 text-black border-gold" : "border-white/25"}`}>{teamA?.name}</button>
          <button onClick={() => onSetWinner(match, match.teamB)} className={`px-4 py-2 rounded-lg border ${match.winner === match.teamB ? "bg-gold/90 text-black border-gold" : "border-white/25"}`}>{teamB?.name}</button>
        </div>
      )}
      {knockout && match.winner && !isTie && <p className="mb-3 text-sm text-green-300/80">المتأهل: {match.winner === match.teamA ? teamA?.name : teamB?.name}</p>}

      {onSaveDetails && <MatchDetailsPanel match={match} teamA={teamA} teamB={teamB} onSaveDetails={onSaveDetails} />}
      {onSaveDateTime && <MatchDateTimeInputs match={match} onSave={onSaveDateTime} />}
    </div>
  );
}

/* ساعة توقيت المباراة الحية: ابدأ / إيقاف مؤقت / تصفير — يعتمد عليها أيضًا العدّاد التنازلي للطرد */
function useMatchClock(match) {
  const clock = match.clock || { running: false, totalSeconds: 900, remainingSeconds: 900, startedAt: null };
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!clock.running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [clock.running, clock.startedAt]);

  const liveRemaining =
    (clock.remainingSeconds ?? clock.totalSeconds ?? 900) -
    (clock.running && clock.startedAt ? (now - clock.startedAt) / 1000 : 0);
  const remainingSeconds = Math.max(0, liveRemaining);
  const totalSeconds = clock.totalSeconds || 900;
  // الوقت "المنقضي" منذ بداية المباراة — تعتمد عليه ميزة العدّاد التنازلي لوقت الطرد
  const elapsedSeconds = Math.max(0, totalSeconds - remainingSeconds);
  const isFinished = remainingSeconds <= 0;

  return { clock, remainingSeconds, totalSeconds, elapsedSeconds, isFinished };
}

const CLOCK_PRESETS = [5, 10, 15, 20, 25, 30, 45, 90];

function MatchClockControls({ match, onSaveClock }) {
  const { clock, remainingSeconds, totalSeconds, isFinished } = useMatchClock(match);
  const finishedNotified = useRef(false);
  const [customMin, setCustomMin] = useState("");
  const mm = Math.floor(remainingSeconds / 60).toString().padStart(2, "0");
  const ss = Math.floor(remainingSeconds % 60).toString().padStart(2, "0");
  const urgent = clock.running && remainingSeconds <= 60 && remainingSeconds > 0;
  const pct = totalSeconds ? Math.min(100, ((totalSeconds - remainingSeconds) / totalSeconds) * 100) : 0;

  // إيقاف تلقائي فور وصول العدّاد للصفر — بدون أي تدخل من المشرف
  useEffect(() => {
    if (isFinished && clock.running && !finishedNotified.current) {
      finishedNotified.current = true;
      playAlarm(5000); // منبّه 5 ثوانٍ عند انتهاء وقت المباراة
      onSaveClock(match.id, { running: false, startedAt: null, remainingSeconds: 0, totalSeconds: clock.totalSeconds });
    }
    if (!isFinished) finishedNotified.current = false;
  }, [isFinished, clock.running]);

  function setDuration(minutes) {
    const seconds = minutes * 60;
    onSaveClock(match.id, { running: false, startedAt: null, totalSeconds: seconds, remainingSeconds: seconds });
  }
  function start() {
    if (remainingSeconds <= 0) return;
    primeAudio(); // يسمح للمتصفح بتشغيل المنبّه لاحقًا
    onSaveClock(match.id, { running: true, startedAt: Date.now(), totalSeconds, remainingSeconds });
  }
  function pause() {
    const elapsedSincePlay = clock.startedAt ? (Date.now() - clock.startedAt) / 1000 : 0;
    const left = Math.max(0, (clock.remainingSeconds ?? totalSeconds) - elapsedSincePlay);
    onSaveClock(match.id, { running: false, startedAt: null, totalSeconds, remainingSeconds: left });
  }
  function reset() {
    onSaveClock(match.id, { running: false, startedAt: null, totalSeconds, remainingSeconds: totalSeconds });
  }

  const notStarted = !clock.running && remainingSeconds === totalSeconds;
  const big = "px-3 py-2 sm:px-5 sm:py-3 rounded-xl text-sm sm:text-base font-bold border-2 active:scale-95 transition";

  return (
    <div className="my-3 sm:my-5 rounded-2xl bg-black/35 border border-white/10 p-3 sm:p-5">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <span
          className={`font-display tabular-nums text-4xl sm:text-7xl leading-none ${
            isFinished ? "text-red-400" : urgent ? "text-red-300 animate-pulse" : clock.running ? "text-green-400" : "text-gold2"
          }`}
        >
          {mm}:{ss}
        </span>
        <div className="flex gap-2 flex-wrap">
          {!clock.running ? (
            <button onClick={start} disabled={remainingSeconds <= 0} className={`${big} bg-green-500/20 text-green-300 border-green-500/50 hover:bg-green-500/30 disabled:opacity-30`}>
              ▶ {remainingSeconds < totalSeconds && remainingSeconds > 0 ? "استئناف" : "ابدأ المباراة"}
            </button>
          ) : (
            <button onClick={pause} className={`${big} bg-amber-500/20 text-amber-300 border-amber-500/50 hover:bg-amber-500/30`}>⏸ إيقاف مؤقت</button>
          )}
          <button onClick={reset} className={`${big} border-white/20 text-white/60 hover:bg-white/5`}>↺ إعادة ضبط</button>
          <button onClick={() => { primeAudio(); playAlarm(1500); }} className={`${big} border-white/20 text-white/60 hover:bg-white/5`} title="تجربة المنبّه">🔔</button>
        </div>
      </div>
      <div className="h-2.5 rounded-full bg-white/10 mt-4 overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-1000 ${clock.running ? "bg-green-400" : "bg-gold/70"}`} style={{ width: `${pct}%` }} />
      </div>
      {isFinished && <p className="text-red-300 font-bold mt-3">⏰ انتهى الوقت!</p>}
      {notStarted && (
        <div className="flex items-center gap-2 flex-wrap mt-4">
          <span className="text-xs text-white/40">مدة المباراة:</span>
          {CLOCK_PRESETS.map((m) => (
            <button
              key={m}
              onClick={() => setDuration(m)}
              className={`text-xs sm:text-sm px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg border ${totalSeconds === m * 60 ? "bg-gold/90 text-black border-gold font-bold" : "border-white/20 text-white/60 hover:bg-white/5"}`}
            >
              {m}′
            </button>
          ))}
          <span className="flex items-center gap-1">
            <input
              type="number"
              min="1"
              max="300"
              inputMode="numeric"
              value={customMin}
              onChange={(e) => setCustomMin(e.target.value)}
              placeholder="مخصص"
              className="w-20 text-xs sm:text-sm text-center px-2 py-1 sm:py-1.5 rounded-lg bg-black/40 border border-white/20 outline-none focus:border-gold/60"
            />
            <button
              onClick={() => {
                const n = Math.round(Number(customMin));
                if (n >= 1 && n <= 300) {
                  setDuration(n);
                  setCustomMin("");
                }
              }}
              disabled={!(Number(customMin) >= 1)}
              className="text-xs sm:text-sm px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg border border-gold/40 text-gold2 hover:bg-gold/10 disabled:opacity-30"
            >
              تطبيق ′
            </button>
          </span>
        </div>
      )}
    </div>
  );
}

/* حقول التاريخ والوقت والملعب (مشتركة بين مباريات المجموعات وخروج المغلوب) */
function MatchDateTimeInputs({ match, onSave }) {
  const [date, setDate] = useState(match.date || "");
  const [time, setTime] = useState(match.time || "");
  const [venue, setVenue] = useState(match.venue || "");
  return (
    <div className="flex flex-wrap items-center gap-2 mt-4">
      <span className="text-[11px] text-white/40">📅</span>
      <input
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        onBlur={() => onSave(match.id, date, time, venue)}
        className="bg-black/20 border border-white/10 rounded px-3 py-2 text-sm outline-none focus:border-gold/50 [color-scheme:dark]"
      />
      <input
        type="time"
        value={time}
        onChange={(e) => setTime(e.target.value)}
        onBlur={() => onSave(match.id, date, time, venue)}
        className="bg-black/20 border border-white/10 rounded px-3 py-2 text-sm outline-none focus:border-gold/50 [color-scheme:dark]"
      />
      <span className="text-[11px] text-white/40">📍</span>
      <input
        value={venue}
        onChange={(e) => setVenue(e.target.value)}
        onBlur={() => onSave(match.id, date, time, venue)}
        placeholder="الملعب"
        className="bg-black/20 border border-white/10 rounded px-2 py-1.5 text-xs sm:px-3 sm:py-2 sm:text-sm outline-none focus:border-gold/50 w-28 sm:w-36"
      />
    </div>
  );
}

/* ---------------- تفاصيل المباراة: أهداف بالدقيقة + إنذارات + ملاحظات ---------------- */
function MatchDetailsPanel({ match, teamA, teamB, onSaveDetails }) {
  const [open, setOpen] = useState(!!match.clock?.running);
  const [events, setEvents] = useState(match.events || []);
  const [notes, setNotes] = useState(match.notes || "");
  const [motm, setMotm] = useState(match.motm || null);
  const [lineups, setLineups] = useState(
    match.lineups || { A: { starting: [], subs: [] }, B: { starting: [], subs: [] } }
  );
  const { elapsedSeconds } = useMatchClock(match);
  const elapsedMinutes = elapsedSeconds / 60;

  const playersA = teamA?.players || [];
  const playersB = teamB?.players || [];

  // ضغطة واحدة = حدث فوري محفوظ وظاهر للزوار (الدقيقة تؤخذ من ساعة المباراة)
  const scoreRef = useRef({ A: match.scoreA ?? 0, B: match.scoreB ?? 0 });
  useEffect(() => {
    scoreRef.current = { A: match.scoreA ?? 0, B: match.scoreB ?? 0 };
  }, [match.scoreA, match.scoreB]);

  function quickAdd(side, type, playerId, assistId) {
    const minute = Math.max(1, Math.ceil(elapsedMinutes));
    const mk = (t, extra = {}) => ({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      side, type: t, playerId, minute, ...extra,
    });
    const added = [mk(type, type === "red" ? { suspensionMinutes: 5 } : type === "goal" && assistId ? { assistId } : {})];
    let msg = { goal: "⚽ هدف!", save: "🧤 تصدٍّ", yellow: "🟨 إنذار", red: "🟥 طرد" }[type] || "تمت الإضافة";
    // إنذار ثانٍ لنفس اللاعب = طرد تلقائي
    const hadYellow = events.some((e) => e.type === "yellow" && e.side === side && e.playerId === playerId);
    const hadRed = events.some((e) => e.type === "red" && e.side === side && e.playerId === playerId);
    if (type === "yellow" && playerId && hadYellow && !hadRed) {
      added.push(mk("red", { suspensionMinutes: 5 }));
      msg = "🟨🟨 إنذار ثانٍ ← 🟥 طرد تلقائي";
    }
    const next = [...events, ...added];
    setEvents(next);
    const patch = { events: next };
    if (type === "goal") {
      scoreRef.current[side] += 1;
      patch.scoreA = scoreRef.current.A;
      patch.scoreB = scoreRef.current.B;
      patch.played = true;
      msg += ` النتيجة ${patch.scoreA} - ${patch.scoreB}`;
    }
    onSaveDetails(match.id, patch, msg);
  }

  function updateEvent(idx, patch) {
    const list = [...events];
    list[idx] = { ...list[idx], ...patch };
    setEvents(list);
  }
  function removeEvent(idx) {
    const ev = events[idx];
    const next = events.filter((_, k) => k !== idx);
    setEvents(next);
    if (ev?.type === "goal") {
      scoreRef.current[ev.side] = Math.max(0, scoreRef.current[ev.side] - 1);
      onSaveDetails(match.id, { events: next, scoreA: scoreRef.current.A, scoreB: scoreRef.current.B }, "تم حذف الهدف وتعديل النتيجة");
    } else {
      onSaveDetails(match.id, { events: next }, "تم حذف الحدث");
    }
  }
  function toggleLineup(side, group, playerId) {
    const current = lineups[side][group];
    const next = current.includes(playerId) ? current.filter((id) => id !== playerId) : [...current, playerId];
    setLineups({ ...lineups, [side]: { ...lineups[side], [group]: next } });
  }
  // طلب حفظ واحد فقط يحمل كل التغييرات معًا (كان سابقًا 4 طلبات منفصلة تتسابق
  // وتمحو تعديلات بعضها البعض عند الحفظ في نفس اللحظة)
  function saveAll() {
    onSaveDetails(match.id, { events, notes, motm, lineups });
  }

  const goalsCount = (match.events || []).filter((e) => e.type === "goal").length;
  const cardsCount = (match.events || []).filter((e) => e.type === "yellow" || e.type === "red").length;

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="w-full py-3 rounded-xl border-2 border-gold/30 bg-gold/5 text-gold2 text-sm font-bold hover:bg-gold/10 transition">
        📋 تفاصيل المباراة {goalsCount > 0 || cardsCount > 0 ? `(⚽ ${goalsCount} · 🟨 ${cardsCount})` : ""}
      </button>
    );
  }

  const sorted = [...events].sort((x, y) => (Number(x.minute) || 0) - (Number(y.minute) || 0));
  const allPlayersForMotm = [
    ...playersA.map((p) => ({ ...p, side: "A", teamName: teamA?.name })),
    ...playersB.map((p) => ({ ...p, side: "B", teamName: teamB?.name })),
  ];

  return (
    <div className="mt-3 bg-black/20 rounded-2xl p-3 sm:p-4 space-y-4">
      <div className="grid lg:grid-cols-2 gap-4">
        <EventSide label={teamA?.name} side="A" players={playersA} events={sorted} allEvents={events} onAdd={quickAdd} onChange={updateEvent} onRemove={removeEvent} elapsedMinutes={elapsedMinutes} />
        <EventSide label={teamB?.name} side="B" players={playersB} events={sorted} allEvents={events} onAdd={quickAdd} onChange={updateEvent} onRemove={removeEvent} elapsedMinutes={elapsedMinutes} />
      </div>

      {allPlayersForMotm.length > 0 && (
        <div>
          <label className="block text-xs text-white/50 mb-1">⭐ أفضل لاعب في المباراة (Man of the Match)</label>
          <select
            value={motm ? `${motm.side}:${motm.playerId}` : ""}
            onChange={(e) => {
              if (!e.target.value) return setMotm(null);
              const [side, playerId] = e.target.value.split(":");
              setMotm({ side, playerId });
            }}
            className="w-full rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-xs outline-none focus:border-gold/50"
          >
            <option value="">— بدون —</option>
            {allPlayersForMotm.map((p) => (
              <option key={`${p.side}:${p.id}`} value={`${p.side}:${p.id}`}>{p.name} ({p.teamName})</option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label className="block text-xs text-white/50 mb-1.5">🧩 التشكيلة (أساسي / احتياطي)</label>
        <div className="grid sm:grid-cols-2 gap-3">
          <LineupSide label={teamA?.name} players={playersA} lineup={lineups.A} onToggle={(g, id) => toggleLineup("A", g, id)} />
          <LineupSide label={teamB?.name} players={playersB} lineup={lineups.B} onToggle={(g, id) => toggleLineup("B", g, id)} />
        </div>
      </div>

      <div>
        <label className="block text-xs text-white/50 mb-1">ملاحظات المباراة (اختياري)</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          placeholder="مثال: تأجلت المباراة نصف ساعة بسبب المطر..."
          className="w-full rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-xs outline-none focus:border-gold/50 resize-none"
        />
      </div>
      <div className="flex justify-end gap-2 flex-wrap">
        {events.length > 0 && (
          <button onClick={() => removeEvent(events.length - 1)} className="text-xs px-3 py-1.5 rounded border border-amber-500/40 text-amber-300 hover:bg-amber-500/10">
            ↩ تراجع عن آخر حدث
          </button>
        )}
        <button onClick={() => setOpen(false)} className="text-xs px-3 py-1.5 rounded border border-white/15 text-white/60 hover:bg-white/5">إغلاق</button>
        <button onClick={() => { saveAll(); setOpen(false); }} className="text-xs px-3 py-1.5 rounded bg-gold/90 text-black font-semibold hover:bg-gold2">حفظ التفاصيل</button>
      </div>
    </div>
  );
}

/* اختيار الأساسيين والاحتياط لكل فريق في مباراة معينة */
function LineupSide({ label, players, lineup, onToggle }) {
  if (players.length === 0) {
    return (
      <div>
        <p className="text-xs text-white/50 mb-1">{label}</p>
        <p className="text-[11px] text-white/30">لا لاعبون مسجّلون.</p>
      </div>
    );
  }
  return (
    <div>
      <p className="text-xs text-white/50 mb-1">{label}</p>
      <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
        {players.map((p) => {
          const isStarting = lineup.starting.includes(p.id);
          const isSub = lineup.subs.includes(p.id);
          return (
            <div key={p.id} className="flex items-center justify-between text-[11px] gap-2">
              <span className="truncate flex-1">{p.name}</span>
              <button
                onClick={() => onToggle("starting", p.id)}
                className={`px-1.5 py-0.5 rounded ${isStarting ? "bg-gold/90 text-black" : "border border-white/15 text-white/50"}`}
              >
                أساسي
              </button>
              <button
                onClick={() => onToggle("subs", p.id)}
                className={`px-1.5 py-0.5 rounded ${isSub ? "bg-ember/70 text-white" : "border border-white/15 text-white/50"}`}
              >
                احتياط
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EventSide({ label, side, players, allEvents, onAdd, onChange, onRemove, elapsedMinutes = 0 }) {
  // اختيار لاعب بنقرة واحدة ثم زر الحدث (يُصفَّر الاختيار بعد كل حدث لتفادي التكرار بالخطأ)
  const [pid, setPid] = useState("");
  const [aid, setAid] = useState("");
  const [showAssist, setShowAssist] = useState(false);
  const curPid = players.some((p) => p.id === pid) ? pid : "";
  const rows = allEvents.map((e, i) => ({ e, i })).filter(({ e }) => e.side === side);
  const accent = side === "A" ? "border-gold/40" : "border-sky-400/40";
  const btn = "h-14 sm:h-16 rounded-xl text-base sm:text-lg font-bold border-2 active:scale-95 transition disabled:opacity-30 disabled:active:scale-100";
  const POS = { GK: "حارس", DEF: "مدافع", MID: "وسط", FWD: "مهاجم" };
  const selected = players.find((p) => p.id === curPid);
  const assistant = players.find((p) => p.id === aid);

  function fire(type) {
    if (!curPid) return;
    try {
      navigator.vibrate?.(type === "goal" ? [40, 30, 40] : 30);
    } catch {}
    onAdd(side, type, curPid, type === "goal" ? aid : undefined);
    setPid("");
    setAid("");
    setShowAssist(false);
  }

  if (players.length === 0) {
    return (
      <div className={`rounded-2xl border-2 ${accent} p-4`}>
        <p className="font-brand text-xl text-white mb-1">{label}</p>
        <p className="text-xs text-white/40">لا لاعبون مسجّلون — سجّلهم من تبويب "اللاعبون".</p>
      </div>
    );
  }

  return (
    <div className={`rounded-2xl border-2 ${accent} bg-black/25 p-3 sm:p-4`}>
      <p className="font-brand text-lg sm:text-2xl text-white mb-2 sm:mb-3">{label}</p>

      <div className="rounded-xl bg-gold/5 border border-gold/25 p-2.5 sm:p-3 mb-4 space-y-3">
        <p className="text-xs text-gold2/80">⚡ ١) اضغط اللاعب  ←  ٢) اضغط الحدث (الدقيقة من ساعة المباراة)</p>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {players.map((p) => {
            const on = p.id === curPid;
            return (
              <button
                key={p.id}
                onClick={() => setPid(on ? "" : p.id)}
                className={`min-h-[52px] rounded-xl border-2 px-2 py-1.5 text-center active:scale-95 transition ${on ? "border-gold bg-gold/25 text-white shadow-[0_0_12px_rgba(212,175,55,.35)]" : "border-white/15 bg-black/30 text-white/80 hover:border-white/30"}`}
              >
                <span className="block text-sm sm:text-base font-semibold leading-tight truncate">{p.name}</span>
                {p.pos && <span className="block text-[10px] text-white/40">{POS[p.pos] || p.pos}</span>}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => fire("goal")} disabled={!curPid} className={`${btn} bg-gold/20 text-gold2 border-gold/50 hover:bg-gold/30`}>⚽ هدف</button>
          <button onClick={() => fire("save")} disabled={!curPid} className={`${btn} bg-blue-400/15 text-blue-300 border-blue-400/40 hover:bg-blue-400/25`}>🧤 تصدٍّ</button>
          <button onClick={() => fire("yellow")} disabled={!curPid} className={`${btn} bg-yellow-300/15 text-yellow-300 border-yellow-300/40 hover:bg-yellow-300/25`}>🟨 إنذار</button>
          <button onClick={() => fire("red")} disabled={!curPid} className={`${btn} bg-red-500/15 text-red-300 border-red-500/40 hover:bg-red-500/25`}>🟥 طرد</button>
        </div>
        <p className="text-[11px] text-center text-white/40 min-h-[16px]">
          {selected ? `المحدد: ${selected.name}${assistant ? ` · 🅰️ ${assistant.name}` : ""}` : "لم يُحدَّد لاعب"}
        </p>

        <div>
          <button
            onClick={() => setShowAssist((v) => !v)}
            disabled={!curPid}
            className="w-full text-xs py-2 rounded-lg border border-white/15 text-white/60 hover:bg-white/5 disabled:opacity-30"
          >
            🅰️ {assistant ? `تمريرة حاسمة: ${assistant.name} (غيّر)` : "إضافة تمريرة حاسمة للهدف (اختياري)"} {showAssist ? "▲" : "▼"}
          </button>
          {showAssist && curPid && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mt-2">
              {players.filter((p) => p.id !== curPid).map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setAid(aid === p.id ? "" : p.id);
                    setShowAssist(false);
                  }}
                  className={`min-h-[44px] rounded-lg border px-2 py-1 text-sm truncate ${aid === p.id ? "border-sky-400 bg-sky-400/20 text-white" : "border-white/15 bg-black/30 text-white/70"}`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <p className="text-xs text-white/40 mb-2">سجلّ الأحداث ({rows.length})</p>
      <div className="space-y-2">
        {rows.length === 0 && <p className="text-white/25 text-sm">لا أحداث بعد.</p>}
        {rows.map(({ e, i }) => (
          <div key={e.id} className="rounded-xl border border-white/10 bg-black/30 p-2.5">
            <div className="flex items-center gap-2">
              <span className="text-2xl w-8 text-center">{e.type === "goal" ? "⚽" : e.type === "save" ? "🧤" : e.type === "yellow" ? "🟨" : "🟥"}</span>
              <select value={e.playerId} onChange={(ev) => onChange(i, { playerId: ev.target.value })} className="flex-1 min-w-0 bg-black/40 border border-white/15 rounded-lg px-2 py-2 text-sm outline-none focus:border-gold/50">
                {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <input
                type="number" min="1" max="130" value={e.minute}
                onChange={(ev) => onChange(i, { minute: ev.target.value })}
                placeholder="د"
                className="w-14 text-center bg-black/40 border border-white/15 rounded-lg px-1 py-2 text-sm outline-none focus:border-gold/50"
              />
              <button onClick={() => onRemove(i)} className="w-9 h-9 rounded-lg text-red-400/70 hover:text-red-400 hover:bg-red-500/10 text-lg">×</button>
            </div>
            {e.type === "goal" && (
              <select value={e.assistId || ""} onChange={(ev) => onChange(i, { assistId: ev.target.value || undefined })} className="mt-2 w-full bg-black/40 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white/70 outline-none">
                <option value="">🅰️ بدون تمريرة حاسمة</option>
                {players.filter((p) => p.id !== e.playerId).map((p) => <option key={p.id} value={p.id}>🅰️ {p.name}</option>)}
              </select>
            )}
            {e.type === "red" && (
              <div className="flex items-center gap-2 mt-2">
                <span className="text-[11px] text-white/40">مدة الطرد (د):</span>
                <input type="number" min="1" value={e.suspensionMinutes ?? 5} onChange={(ev) => onChange(i, { suspensionMinutes: Number(ev.target.value) })} className="w-14 text-center bg-black/40 border border-red-500/30 rounded-lg px-1 py-1 text-sm outline-none" />
                <RedCardCountdown minute={e.minute} suspensionMinutes={e.suspensionMinutes ?? 5} elapsedMinutes={elapsedMinutes} />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* عدّاد تنازلي لوقت الطرد، مرتبط تلقائيًا بساعة توقيت المباراة الحية */
function RedCardCountdown({ minute, suspensionMinutes, elapsedMinutes }) {
  if (!minute) return <span className="text-[10px] text-white/25">حدّد الدقيقة</span>;
  const endMinute = (Number(minute) || 0) + (Number(suspensionMinutes) || 0);
  const remaining = endMinute - elapsedMinutes;
  if (remaining <= 0) {
    return <span className="text-[10px] text-white/30">انتهى وقت الطرد</span>;
  }
  const mm = Math.floor(remaining).toString().padStart(2, "0");
  const ss = Math.floor((remaining % 1) * 60).toString().padStart(2, "0");
  return <span className="text-[10px] text-red-300 font-display text-sm tabular-nums">⏳ {mm}:{ss}</span>;
}

/* ---------------- خروج المغلوب ---------------- */
function KnockoutTab({ data, refresh, flash, celebrate }) {
  const teamById = Object.fromEntries(data.teams.map((t) => [t.id, t]));
  const [roundName, setRoundName] = useState("ربع النهائي");
  const [selected, setSelected] = useState([]);

  const knockoutMatches = data.matches.filter((m) => m.stage === "knockout");
  const rounds = [...new Set(knockoutMatches.map((m) => m.round))];

  function toggleTeam(id) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function runKnockoutDraw() {
    if (selected.length < 2) {
      flash("اختر فريقين على الأقل", true);
      return;
    }
    try {
      await callApi("/api/knockout/draw", "POST", { teamIds: selected, roundName });
      setSelected([]);
      await refresh();
      flash("تمت قرعة الدور الإقصائي");
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function saveScore(m, scoreA, scoreB) {
    const played = scoreA !== "" && scoreB !== "";
    try {
      await callApi(`/api/matches/${m.id}`, "PUT", {
        scoreA: scoreA === "" ? null : Number(scoreA),
        scoreB: scoreB === "" ? null : Number(scoreB),
        played,
      });
      await refresh();
      if (played) celebrate?.();
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function saveDateTime(matchId, date, time, venue) {
    try {
      await callApi(`/api/matches/${matchId}`, "PUT", { date, time, venue });
      const conflict = findVenueConflict(data.matches, { id: matchId, date, time, venue });
      await refresh();
      if (conflict) {
        const a = teamById[conflict.teamA]?.name || "؟";
        const b = teamById[conflict.teamB]?.name || "؟";
        flash(`⚠️ تعارض مواعيد: نفس الملعب والوقت محجوز أيضًا لمباراة ${a} ضد ${b}`, true);
      }
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function setWinnerManually(m, winnerId) {
    try {
      await callApi(`/api/matches/${m.id}`, "PUT", { winner: winnerId });
      await refresh();
    } catch (e) {
      flash(e.message, true);
    }
  }

  // طلب واحد فقط يحفظ الأهداف والملاحظات وأفضل لاعب والتشكيلة معًا
  // (بدل 4 طلبات منفصلة كانت تتسابق وتمحو تعديلات بعضها البعض)
  async function saveDetails(matchId, patch, msg) {
    try {
      await callApi(`/api/matches/${matchId}`, "PUT", patch);
      await refresh();
      flash(msg || "تم حفظ تفاصيل المباراة");
    } catch (e) {
      flash(e.message, true);
    }
  }

  // بدون رسالة تأكيد في كل مرة (تُستخدم بكثرة عند بدء/إيقاف ساعة المباراة)
  async function saveClock(matchId, clock) {
    try {
      await callApi(`/api/matches/${matchId}`, "PUT", { clock });
      await refresh();
    } catch (e) {
      flash(e.message, true);
    }
  }


  async function deleteMatch(id) {
    if (!confirm("حذف هذه المباراة؟")) return;
    try {
      await callApi(`/api/matches/${id}`, "DELETE");
      await refresh();
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function addManualKnockoutMatch(teamAId, teamBId, round, resetFn) {
    if (!teamAId || !teamBId || teamAId === teamBId) {
      flash("اختر فريقين مختلفين", true);
      return;
    }
    if (!round?.trim()) {
      flash("أدخل اسم الدور", true);
      return;
    }
    try {
      await callApi("/api/matches", "POST", { stage: "knockout", teamA: teamAId, teamB: teamBId, round: round.trim() });
      resetFn();
      await refresh();
      flash("تمت إضافة المباراة يدويًا");
    } catch (e) {
      flash(e.message, true);
    }
  }

  return (
    <div className="space-y-6">
      <div className="glass-card rounded-2xl p-4 sm:p-6">
        <h2 className="font-display text-xl sm:text-2xl text-gold2 mb-3">قرعة دور إقصائي جديد</h2>
        <p className="text-white/50 text-sm mb-4">اختر الفرق المؤهلة لهذا الدور، ثم اضغط "إجراء القرعة" — سيتم تشكيل المباريات عشوائيًا بشكل زوجي.</p>
        <RoundNamePicker value={roundName} onChange={setRoundName} />
        <div className="flex flex-wrap gap-2 mb-4">
          {data.teams.map((t) => (
            <button key={t.id} onClick={() => toggleTeam(t.id)} className={`px-3 py-1.5 rounded-lg text-sm border transition ${selected.includes(t.id) ? "bg-gold/90 text-black border-gold" : "border-white/15 text-white/70 hover:bg-white/5"}`}>
              {t.name}
            </button>
          ))}
        </div>
        <button onClick={runKnockoutDraw} className="px-5 py-2.5 rounded-lg bg-gold/90 text-black font-semibold hover:bg-gold2 transition">
          إجراء القرعة ({selected.length} فريق مختار)
        </button>
      </div>

      <div className="glass-card rounded-2xl p-4 sm:p-6">
        <h2 className="font-display text-xl sm:text-2xl text-gold2 mb-3">إضافة مباراة إقصائية يدويًا</h2>
        <p className="text-white/50 text-sm mb-4">تحكّم كامل: حدد أي فريقين مباشرة بدل الاعتماد على القرعة العشوائية.</p>
        <ManualKnockoutForm teams={data.teams} onAdd={addManualKnockoutMatch} />
      </div>

      {rounds.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 text-center text-white/50">لا توجد أدوار إقصائية بعد.</div>
      ) : (
        rounds.map((roundLabel) => (
          <div key={roundLabel} className="glass-card rounded-2xl p-4 sm:p-6">
            <h3 className="font-display text-xl sm:text-2xl text-gold2 mb-4">{roundLabel}</h3>
            <div className="space-y-2">
              {knockoutMatches.filter((m) => m.round === roundLabel).map((m) => (
                <MatchRow
                  key={m.id}
                  match={m}
                  teamA={teamById[m.teamA]}
                  teamB={teamById[m.teamB]}
                  onSave={saveScore}
                  onDelete={deleteMatch}
                  onSaveDateTime={saveDateTime}
                  onSaveDetails={saveDetails}
                  onSaveClock={saveClock}
                  knockout
                  onSetWinner={setWinnerManually}
                />
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  );
}

/* نموذج إضافة مباراة إقصائية يدويًا (تحكم كامل، بدل الاعتماد فقط على القرعة العشوائية) */
const ROUND_PRESETS = [
  { name: "ربع النهائي", icon: "🥉", theme: "border-orange-700/50 text-orange-300 bg-orange-700/10", activeTheme: "bg-orange-700/80 text-white border-orange-600", tagline: "🥉 الطريق إلى القمة يبدأ الآن" },
  { name: "نصف النهائي", icon: "🥈", theme: "border-slate-400/50 text-slate-200 bg-slate-400/10", activeTheme: "bg-slate-300 text-black border-slate-200", tagline: "🥈 على بعد خطوة واحدة من التاريخ" },
  { name: "النهائي", icon: "🥇", theme: "border-gold/50 text-gold2 bg-gold/10", activeTheme: "bg-gold text-black border-gold2", tagline: "🥇 ليلة الحسم الكبرى — كل شيء على المحك!" },
];

function RoundNamePicker({ value, onChange }) {
  const [customMode, setCustomMode] = useState(!ROUND_PRESETS.some((p) => p.name === value) && !!value);
  const activePreset = ROUND_PRESETS.find((p) => p.name === value);

  return (
    <div className="mb-4">
      <div className="flex flex-wrap gap-2 mb-2">
        {ROUND_PRESETS.map((p) => {
          const active = value === p.name;
          return (
            <button
              key={p.name}
              onClick={() => {
                setCustomMode(false);
                onChange(p.name);
              }}
              className={`px-3 py-1.5 rounded-lg text-sm border font-semibold transition ${active ? p.activeTheme : p.theme + " hover:brightness-125"}`}
            >
              {p.icon} {p.name}
            </button>
          );
        })}
        <button
          onClick={() => {
            setCustomMode(true);
            onChange("");
          }}
          className={`px-3 py-1.5 rounded-lg text-sm border font-semibold transition ${customMode ? "bg-white/20 text-white border-white/40" : "border-white/15 text-white/50 hover:bg-white/5"}`}
        >
          ✏️ اسم مخصّص
        </button>
      </div>
      {customMode && (
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="اكتب اسم الدور (مثال: دور الـ16)"
          className="w-full max-w-xs rounded-lg bg-black/30 border border-white/10 px-4 py-2 text-sm outline-none focus:border-gold/50"
        />
      )}
      {activePreset && (
        <p className="text-xs text-white/40 mt-1.5 pop-in">{activePreset.tagline}</p>
      )}
    </div>
  );
}

function ManualKnockoutForm({ teams, onAdd }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [round, setRound] = useState("ربع النهائي");

  return (
    <div>
      <RoundNamePicker value={round} onChange={setRound} />
      <div className="flex flex-wrap items-center gap-2">
        <select value={a} onChange={(e) => setA(e.target.value)} className="rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-sm outline-none focus:border-gold/50">
          <option value="">الفريق الأول</option>
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <span className="text-white/30 text-sm">ضد</span>
        <select value={b} onChange={(e) => setB(e.target.value)} className="rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-sm outline-none focus:border-gold/50">
          <option value="">الفريق الثاني</option>
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <button
          onClick={() => onAdd(a, b, round, () => { setA(""); setB(""); })}
          className="px-3 py-2 rounded-lg bg-gold/90 text-black text-sm font-semibold hover:bg-gold2 transition"
        >
          إضافة المباراة
        </button>
      </div>
    </div>
  );
}

function ScoreInput({ match, side, onSave }) {
  const field = side === "A" ? "scoreA" : "scoreB";
  const [val, setVal] = useState(match[field] ?? "");
  useEffect(() => {
    setVal(match[field] ?? "");
  }, [match[field]]);
  return (
    <input
      type="number"
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onBlur={() => {
        const a = side === "A" ? val : match.scoreA ?? "";
        const b = side === "B" ? val : match.scoreB ?? "";
        onSave(match, a, b);
      }}
      className="w-14 text-center bg-black/20 border border-white/10 rounded px-1 py-1 outline-none focus:border-gold/50"
    />
  );
}

/* ---------------- اللاعبون ---------------- */
function PlayersTab({ data, refresh, flash }) {
  const scorers = computeTopScorers(data.teams, data.matches);
  const goalsByPlayerId = Object.fromEntries(
    scorers.filter((s) => s.playerId).map((s) => [s.playerId, s.goals])
  );

  async function addPlayer(teamId, name, clearInput) {
    const names = String(name || "").split(/[\n,،]+/).map((s) => s.trim()).filter(Boolean);
    if (!names.length) return;
    try {
      for (const n of names) await callApi("/api/players", "POST", { teamId, name: n });
      clearInput();
      await refresh();
      flash(names.length > 1 ? `تمت إضافة ${names.length} لاعبين` : "تمت إضافة اللاعب");
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function removePlayer(teamId, playerId) {
    if (!confirm("حذف هذا اللاعب من القائمة؟")) return;
    try {
      await callApi(`/api/players/${teamId}/${playerId}`, "DELETE");
      await refresh();
      flash("تم حذف اللاعب");
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function setCaptain(teamId, playerId) {
    try {
      await callApi(`/api/teams/${teamId}`, "PUT", { captainId: playerId || null });
      await refresh();
      flash("تم تحديد الكابتن");
    } catch (e) {
      flash(e.message, true);
    }
  }

  // مركز اللاعب يُستخدم في بطاقات FIFA والأوسمة (Iron Wall) ونقاط الفانتازي
  async function setPos(teamId, playerId, pos) {
    const team = data.teams.find((t) => t.id === teamId);
    try {
      await callApi(`/api/teams/${teamId}`, "PUT", { players: (team.players || []).map((p) => (p.id === playerId ? { ...p, pos } : p)) });
      await refresh();
    } catch (e) {
      flash(e.message, true);
    }
  }

  if (data.teams.length === 0) {
    return <div className="glass-card rounded-2xl p-8 text-center text-white/50">أضف فرقًا أولًا من تبويب "الفرق" حتى تستطيع تسجيل لاعبيها.</div>;
  }

  return (
    <div className="space-y-6">
      <p className="text-white/50 text-sm">
        سجّل هنا أسماء لاعبي كل فريق مرة واحدة — بعدها يمكنك اختيارهم مباشرة عند تسجيل
        الهدافين في أي مباراة، وستُحسب أهدافهم تلقائيًا في قائمة الهدافين.
      </p>
      <div className="grid sm:grid-cols-2 gap-4">
        {data.teams.map((t) => (
          <TeamPlayersCard
            key={t.id}
            team={t}
            goalsByPlayerId={goalsByPlayerId}
            onAdd={addPlayer}
            onRemove={removePlayer}
            onSetCaptain={setCaptain}
            onSetPos={setPos}
          />
        ))}
      </div>
    </div>
  );
}

function TeamPlayersCard({ team, goalsByPlayerId, onAdd, onRemove, onSetCaptain, onSetPos }) {
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  const count = (team.players || []).length;
  return (
    <div className="glass-card rounded-2xl">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center gap-3 p-4 text-start">
        <TeamLogo team={team} size={36} />
        <span className="flex-1 font-display text-xl text-gold2 truncate">{team.name}</span>
        <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-white/60">{count} لاعب</span>
        <span className={`text-white/40 transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open && (
        <div className="px-4 pb-4 pop-in">
          {count === 0 ? (
            <p className="text-white/30 text-xs mb-3">لا لاعبون مسجّلون بعد.</p>
          ) : (
            <ul className="space-y-1.5 mb-3">
              {team.players.map((p) => (
                <li key={p.id} className="rounded-xl border border-white/10 px-3 py-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="truncate">{p.name}</span>
                      {team.captainId === p.id && <span className="text-gold2 text-xs font-bold" title="كابتن الفريق">(C)</span>}
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      {goalsByPlayerId[p.id] > 0 && <span className="text-gold2 font-display text-base">⚽ {goalsByPlayerId[p.id]}</span>}
                      <select value={p.pos || ""} onChange={(e) => onSetPos(team.id, p.id, e.target.value)} className="bg-black/40 border border-white/15 rounded-lg px-1.5 py-1.5 text-[11px] outline-none" title="مركز اللاعب">
                        <option value="">المركز؟</option>
                        <option value="GK">🧤 حارس</option>
                        <option value="DEF">🛡️ مدافع</option>
                        <option value="MID">🎯 وسط</option>
                        <option value="FWD">⚽ مهاجم</option>
                      </select>
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-1.5">
                    <button onClick={() => onSetCaptain(team.id, team.captainId === p.id ? null : p.id)} className={`text-xs ${team.captainId === p.id ? "text-gold2" : "text-white/40 hover:text-gold2"}`}>
                      {team.captainId === p.id ? "★ كابتن" : "تعيين كابتن"}
                    </button>
                    <button onClick={() => onRemove(team.id, p.id)} className="text-red-400/60 hover:text-red-400 text-xs">حذف</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && onAdd(team.id, name, () => setName(""))}
              placeholder="اسم لاعب (أو عدة أسماء بفاصلة)"
              className="flex-1 min-w-0 rounded-xl bg-black/30 border border-white/10 px-3 py-2.5 text-sm outline-none focus:border-gold/50"
            />
            <button onClick={() => onAdd(team.id, name, () => setName(""))} className="px-4 py-2.5 rounded-xl bg-gold text-black text-sm font-bold active:scale-95 transition">إضافة</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- الهدافون والجوائز الفردية ---------------- */
function AwardsTab({ data, refresh, flash }) {
  const scorers = computeTopScorers(data.teams, data.matches);
  const awards = data.settings?.awards || {};
  const [bestPlayer, setBestPlayer] = useState(awards.bestPlayer || "");
  const [bestGoalkeeper, setBestGoalkeeper] = useState(awards.bestGoalkeeper || "");
  const [bestYoungPlayer, setBestYoungPlayer] = useState(awards.bestYoungPlayer || "");

  async function saveAwards() {
    try {
      await callApi("/api/data", "PUT", {
        awards: { bestPlayer, bestGoalkeeper, bestYoungPlayer },
      });
      await refresh();
      flash("تم حفظ الجوائز الفردية");
    } catch (e) {
      flash(e.message, true);
    }
  }

  return (
    <div className="space-y-6">
      <div className="glass-card rounded-2xl p-4 sm:p-6">
        <h2 className="font-display text-xl sm:text-2xl text-gold2 mb-4">🏆 قائمة الهدافين</h2>
        <p className="text-white/50 text-sm mb-4">
          محسوبة تلقائيًا من الأهداف التي تسجّلها في تبويبي "مباريات المجموعات" و"خروج المغلوب"
          عبر زر "تسجيل الهدافين" أسفل كل مباراة.
        </p>
        {scorers.length === 0 ? (
          <p className="text-white/40 text-sm">لم تُسجَّل أي أهداف بعد.</p>
        ) : (
          <table className="w-full text-sm max-w-lg">
            <thead>
              <tr className="text-white/40 text-xs">
                <th className="text-right font-normal pb-2">#</th>
                <th className="text-right font-normal pb-2">اللاعب</th>
                <th className="text-right font-normal pb-2">الفريق</th>
                <th className="pb-2">أهداف</th>
              </tr>
            </thead>
            <tbody>
              {scorers.map((s, i) => (
                <tr key={`${s.playerId || s.name}-${s.teamId}`} className="border-t border-white/5">
                  <td className="py-2 text-white/40">{i + 1}</td>
                  <td className="py-2 font-semibold">{s.name}</td>
                  <td className="py-2 text-white/60">{s.teamName}</td>
                  <td className="py-2 text-center font-display text-lg text-gold2">{s.goals}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="glass-card rounded-2xl p-4 sm:p-6 max-w-lg">
        <h2 className="font-display text-xl sm:text-2xl text-gold2 mb-4">🎖️ الجوائز الفردية</h2>
        <p className="text-white/50 text-sm mb-4">
          جوائز تُمنح يدويًا بقرارك (لا تُحسب تلقائيًا) — مثل جوائز نهاية الموسم.
        </p>
        <div className="space-y-4">
          <div>
            <label className="block text-sm text-white/60 mb-1">أفضل لاعب في الدوري</label>
            <input value={bestPlayer} onChange={(e) => setBestPlayer(e.target.value)} placeholder="اسم اللاعب" className="w-full rounded-lg bg-black/30 border border-white/10 px-4 py-2.5 outline-none focus:border-gold/50" />
          </div>
          <div>
            <label className="block text-sm text-white/60 mb-1">أفضل حارس مرمى</label>
            <input value={bestGoalkeeper} onChange={(e) => setBestGoalkeeper(e.target.value)} placeholder="اسم الحارس" className="w-full rounded-lg bg-black/30 border border-white/10 px-4 py-2.5 outline-none focus:border-gold/50" />
          </div>
          <div>
            <label className="block text-sm text-white/60 mb-1">أفضل لاعب شاب</label>
            <input value={bestYoungPlayer} onChange={(e) => setBestYoungPlayer(e.target.value)} placeholder="اسم اللاعب" className="w-full rounded-lg bg-black/30 border border-white/10 px-4 py-2.5 outline-none focus:border-gold/50" />
          </div>
          <button onClick={saveAwards} className="px-5 py-2.5 rounded-lg bg-gold/90 text-black font-semibold hover:bg-gold2 transition">
            حفظ الجوائز
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- أرشيف المواسم + جدول المواعيد + شهادة البطل ---------------- */
function ArchiveTab({ data, refresh, flash }) {
  const [label, setLabel] = useState(data.settings?.season || "");
  const teamById = Object.fromEntries(data.teams.map((t) => [t.id, t]));

  const scheduled = data.matches
    .filter((m) => m.date)
    .sort((a, b) => `${a.date}${a.time || ""}`.localeCompare(`${b.date}${b.time || ""}`));

  async function archiveSeason() {
    if (
      !confirm(
        "سيُحفظ الموسم الحالي بالكامل في الأرشيف، ثم تُمسح الفرق والمجموعات والمباريات لبدء موسم جديد. متابعة؟"
      )
    )
      return;
    try {
      await callApi("/api/season/archive", "POST", { label });
      await refresh();
      flash("تمت أرشفة الموسم بنجاح — يمكنك الآن بدء موسم جديد");
    } catch (e) {
      flash(e.message, true);
    }
  }

  async function downloadCertificate() {
    const championId = data.settings?.championTeamId;
    if (!championId) {
      flash("حدد الفريق البطل أولًا من تبويب الإعدادات", true);
      return;
    }
    const champion = teamById[championId];
    const bestPlayer = data.settings?.awards?.bestPlayer || "";
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      const w = doc.internal.pageSize.getWidth();
      const h = doc.internal.pageSize.getHeight();

      doc.setFillColor(8, 10, 24);
      doc.rect(0, 0, w, h, "F");
      doc.setDrawColor(212, 175, 55);
      doc.setLineWidth(1.2);
      doc.rect(8, 8, w - 16, h - 16);
      doc.setLineWidth(0.4);
      doc.rect(11, 11, w - 22, h - 22);

      doc.setTextColor(212, 175, 55);
      doc.setFontSize(14);
      doc.text(data.settings?.leagueName || "الدوري", w / 2, 30, { align: "center" });

      doc.setFontSize(28);
      doc.text("شهادة تتويج بطل الموسم", w / 2, 48, { align: "center" });

      doc.setTextColor(255, 255, 255);
      doc.setFontSize(16);
      doc.text(`موسم ${data.settings?.season || ""}`, w / 2, 60, { align: "center" });

      doc.setTextColor(243, 214, 117);
      doc.setFontSize(34);
      doc.text(champion?.name || "", w / 2, 85, { align: "center" });

      if (bestPlayer) {
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(13);
        doc.text(`أفضل لاعب في الموسم: ${bestPlayer}`, w / 2, 100, { align: "center" });
      }

      doc.setTextColor(150, 150, 170);
      doc.setFontSize(10);
      doc.text("تهانينا على هذا الإنجاز الاستثنائي", w / 2, h - 20, { align: "center" });

      doc.save(`شهادة-البطل-${champion?.name || "team"}.pdf`);
      flash("تم تحميل الشهادة");
    } catch (e) {
      flash("تعذر إنشاء ملف PDF: " + e.message, true);
    }
  }

  return (
    <div className="space-y-6">
      <div className="glass-card rounded-2xl p-4 sm:p-6">
        <h2 className="font-display text-xl sm:text-2xl text-gold2 mb-2">🗄️ أرشفة الموسم وبدء موسم جديد</h2>
        <p className="text-white/50 text-sm mb-4">
          يحفظ هذا كل بيانات الموسم الحالي (الفرق، المجموعات، النتائج) في الأرشيف بشكل دائم
          للرجوع إليها لاحقًا، ثم يمسح كل شيء لتبدأ موسمًا جديدًا من الصفر.
        </p>
        <div className="flex flex-wrap gap-3">
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="اسم الموسم (مثال: 2025-2026)"
            className="flex-1 min-w-[200px] rounded-lg bg-black/30 border border-white/10 px-4 py-2.5 outline-none focus:border-gold/50"
          />
          <button onClick={archiveSeason} className="px-5 py-2.5 rounded-lg bg-gold/90 text-black font-semibold hover:bg-gold2 transition">
            أرشفة وبدء موسم جديد
          </button>
        </div>
      </div>

      <div className="glass-card rounded-2xl p-4 sm:p-6">
        <h2 className="font-display text-xl sm:text-2xl text-gold2 mb-2">🏆 شهادة تكريم البطل</h2>
        <p className="text-white/50 text-sm mb-4">
          تُنشئ ملف PDF جاهزًا للتحميل والطباعة باسم الفريق البطل (حدده من تبويب الإعدادات أولًا).
        </p>
        <button onClick={downloadCertificate} className="px-5 py-2.5 rounded-lg bg-gold/90 text-black font-semibold hover:bg-gold2 transition">
          تحميل شهادة PDF
        </button>
      </div>

      <div className="glass-card rounded-2xl p-4 sm:p-6">
        <h2 className="font-display text-xl sm:text-2xl text-gold2 mb-3">📍 جدول المواعيد والملاعب</h2>
        {scheduled.length === 0 ? (
          <p className="text-white/40 text-sm">لا توجد مباريات محدَّد لها تاريخ بعد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
              <thead>
                <tr className="text-white/40 text-xs">
                  <th className="text-right font-normal pb-2">التاريخ</th>
                  <th className="text-right font-normal pb-2">الوقت</th>
                  <th className="text-right font-normal pb-2">الملعب</th>
                  <th className="text-right font-normal pb-2">المباراة</th>
                </tr>
              </thead>
              <tbody>
                {scheduled.map((m) => {
                  const conflict = findVenueConflict(data.matches, m);
                  return (
                    <tr key={m.id} className="border-t border-white/5">
                      <td className="py-2">{m.date}</td>
                      <td className="py-2">{m.time || "—"}</td>
                      <td className="py-2">
                        {m.venue || "—"}
                        {conflict && <span className="text-red-400 text-xs mr-1">⚠️ تعارض</span>}
                      </td>
                      <td className="py-2">{teamById[m.teamA]?.name} × {teamById[m.teamB]?.name}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="glass-card rounded-2xl p-4 sm:p-6">
        <h2 className="font-display text-xl sm:text-2xl text-gold2 mb-3">
          المواسم المؤرشفة ({(data.archives || []).length})
        </h2>
        {(data.archives || []).length === 0 ? (
          <p className="text-white/40 text-sm">لا توجد مواسم مؤرشفة بعد.</p>
        ) : (
          <div className="space-y-2">
            {[...(data.archives || [])].reverse().map((a) => (
              <details key={a.id} className="rounded-lg border border-white/10 px-4 py-2">
                <summary className="cursor-pointer text-sm font-semibold text-gold2">
                  {a.label} — {a.teams.length} فرق ({new Date(a.archivedAt).toLocaleDateString("ar")})
                </summary>
                <div className="mt-2 text-xs text-white/60">
                  <FullTableCompact teams={[...a.teams].sort((x, y) => y.points - x.points)} />
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FullTableCompact({ teams }) {
  return (
    <table className="w-full">
      <tbody>
        {teams.map((t, i) => (
          <tr key={t.id} className="border-t border-white/5">
            <td className="py-1 pl-2 text-white/40">{i + 1}</td>
            <td className="py-1">{t.name}</td>
            <td className="py-1 text-center">{t.points} نقطة</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}


/* ---------------- مكوّنات مساعدة ---------------- */
// قسم قابل للطي: يقصّر الصفحات الطويلة
function Collapse({ title, icon, badge, defaultOpen = false, children, className = "" }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`glass-card rounded-2xl ${className}`}>
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center gap-3 px-4 sm:px-6 py-4 text-start">
        {icon && <span className="text-xl">{icon}</span>}
        <span className="flex-1 font-display text-xl sm:text-2xl text-gold2">{title}</span>
        {badge != null && <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-white/60">{badge}</span>}
        <span className={`text-white/40 transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open && <div className="px-4 sm:px-6 pb-4 sm:pb-6 pop-in">{children}</div>}
    </section>
  );
}

// عدّاد بأزرار +/- كبيرة؛ يحفظ تلقائيًا بعد توقّف الضغط بلحظة (بدل كتابة الرقم والخروج من الحقل)
function Stepper({ value, onCommit, min = 0, max = 999, tone = "" }) {
  const [v, setV] = useState(Number(value) || 0);
  const timer = useRef(null);
  useEffect(() => setV(Number(value) || 0), [value]);
  const push = (n) => {
    const nv = Math.max(min, Math.min(max, Math.round(Number(n) || 0)));
    setV(nv);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onCommit(nv), 450);
    try {
      navigator.vibrate?.(8);
    } catch {}
  };
  return (
    <div className="inline-flex items-center rounded-xl border border-white/15 bg-black/30 overflow-hidden" dir="ltr">
      <button type="button" onClick={() => push(v - 1)} className="w-10 h-10 text-xl text-white/70 active:bg-white/10" aria-label="إنقاص">−</button>
      <input type="number" inputMode="numeric" value={v} onFocus={(e) => e.target.select()} onChange={(e) => push(e.target.value)} className={`w-11 h-10 text-center bg-transparent outline-none font-display text-lg ${tone}`} />
      <button type="button" onClick={() => push(v + 1)} className="w-10 h-10 text-xl text-white/70 active:bg-white/10" aria-label="زيادة">+</button>
    </div>
  );
}
