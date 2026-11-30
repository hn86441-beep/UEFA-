import { NextResponse } from "next/server";
import {
  getData,
  saveData,
  defaultData,
  getSoundClips,
  saveSoundClips,
  makeSessionCookie,
  clearSessionCookie,
  isAuthedFromCookieHeader,
  withLock,
  getPublicSounds,
  getSnapshots,
  snapshotData,
} from "../../../lib/server";
import {
  uid,
  computeStandings,
  drawGroups,
  generateGroupMatches,
  drawKnockoutRound,
} from "../../../lib/logic";

// يمنع Vercel من تخزين استجابات هذا المسار مؤقتًا — كل طلب يجب أن يقرأ
// أحدث بيانات من قاعدة البيانات مباشرة (وإلا قد يرى الزوار بيانات قديمة
// حتى بعد حفظ تعديلات جديدة فعليًا).
export const dynamic = "force-dynamic";
export const revalidate = 0;

function ok(body, init) {
  return NextResponse.json(body, init);
}
function fail(message, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

// كل طلب كتابة يُنفَّذ بالتتابع، فلا يمحو طلبٌ تعديلَ طلب آخر (سبب ضياع الأحداث)
const serialize = (fn) => withLock("league-write", fn);

// ===== شعارات الفرق =====
// تُخزَّن كـ data URL داخل بيانات الفريق، وتُقدَّم للزوار كصور مستقلة قابلة للتخزين المؤقت
// (/api/logo/<id>?v=...) حتى لا تثقل استجابة البيانات التي تُحدَّث كل بضع ثوانٍ.
const LOGO_RE = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;
function checkLogo(v) {
  if (v === "" || v == null) return null;
  if (typeof v !== "string" || v.length > 160000 || !LOGO_RE.test(v)) {
    return "صيغة الشعار غير صالحة أو حجمه كبير (الحد الأقصى نحو 120 كيلوبايت)";
  }
  return null;
}
function logoVersion(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i += 7) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36) + s.length.toString(36);
}
function withLogoUrls(data) {
  if (!data?.teams) return data;
  data.teams = data.teams.map((t) =>
    t.logo && t.logo.startsWith("data:") ? { ...t, logo: `/api/logo/${encodeURIComponent(t.id)}?v=${logoVersion(t.logo)}` } : t
  );
  return data;
}

async function readBody(req) {
  return req.json().catch(() => ({}));
}

// نقاط الـ API التي يمكن استدعاؤها دون تسجيل دخول رغم أنها POST (تسجيل الدخول نفسه)
const OPEN_MUTATING = new Set(["auth/login", "auth/logout"]);

async function requireAuth(req, seg) {
  if (OPEN_MUTATING.has(seg)) return null; // مسموح بدون تحقق
  const authed = await isAuthedFromCookieHeader(req.headers.get("cookie") || "");
  if (!authed) return fail("غير مصرح لك. سجّل الدخول كمشرف.", 401);
  return null; // مصرح له
}

// يتحقق من ملف نسخة احتياطية ويعيده بصيغة بيانات الدوري (أو null إن كان غير صالح)
function normalizeBackup(raw) {
  const d = raw && typeof raw === "object" && raw.data && typeof raw.data === "object" ? raw.data : raw;
  if (!d || typeof d !== "object") return null;
  if (!Array.isArray(d.teams) || !Array.isArray(d.groups) || !Array.isArray(d.matches)) return null;
  const base = defaultData();
  return {
    ...base,
    ...d,
    settings: { ...base.settings, ...(d.settings || {}) },
    archives: Array.isArray(d.archives) ? d.archives : [],
  };
}

/* =========================== GET =========================== */
export async function GET(req, ctx) {
  try {
    return await handleGET(req, ctx);
  } catch (e) {
    return fail(e.message || "حدث خطأ غير متوقع في الخادم", 500);
  }
}

async function handleGET(req, { params }) {
  const p = params.path || [];
  const seg = p.join("/");

  if (seg === "data") {
    const data = await getData();
    if (!data.archives) data.archives = [];
    // نُرسل روابط خفيفة بدل ملفات الصوت الكاملة (كانت تثقل كل تحديث)
    const clips = await getSoundClips();
    data.settings = {
      ...data.settings,
      soundClips: Object.fromEntries(Object.keys(clips).map((k) => [k, `/api/sounds/${k}`])),
    };
    return ok(withLogoUrls(data));
  }
  // نسخة خفيفة للزوار (بلا ملفات صوت) + قائمة أنواع المقاطع لتشغيلها كملفات
  if (seg === "lite") {
    const data = await getData();
    if (!data.archives) data.archives = [];
    let version = "";
    let types = [];
    try {
      const pub = await getPublicSounds();
      version = pub.version;
      types = Object.keys(pub.clips || {});
    } catch {}
    return ok(
      { ...withLogoUrls(data), settings: { ...data.settings, soundClips: undefined }, soundsVersion: version, soundTypes: types },
      { headers: { "Cache-Control": "public, s-maxage=2, stale-while-revalidate=5" } }
    );
  }
  // ---- النسخ الاحتياطي (للمشرف فقط) ----
  if (seg === "backup" || seg === "backup/snapshots") {
    const authFail = await requireAuth(req, seg);
    if (authFail) return authFail;
    if (seg === "backup/snapshots") {
      const list = await getSnapshots();
      return ok(
        list.map((s) => ({
          id: s.id,
          t: s.t,
          label: s.label,
          teams: s.data?.teams?.length || 0,
          matches: s.data?.matches?.length || 0,
        })),
        { headers: { "Cache-Control": "no-store" } }
      );
    }
    const data = await getData();
    const out = { app: "league-champions", version: 1, exportedAt: new Date().toISOString(), data };
    if (new URL(req.url).searchParams.get("sounds") === "1") out.sounds = await getSoundClips();
    return ok(out, { headers: { "Cache-Control": "no-store" } });
  }
  if (seg === "auth/check") {
    const authed = await isAuthedFromCookieHeader(req.headers.get("cookie") || "");
    return ok({ authed });
  }
  // أداة تشخيص آمنة: تكشف فقط "هل المتغير موجود؟" (true/false) ولا تكشف قيمته الفعلية أبدًا
  if (seg === "diag") {
    return ok({
      hasUpstashUrl: !!process.env.UPSTASH_REDIS_REST_URL,
      hasUpstashToken: !!process.env.UPSTASH_REDIS_REST_TOKEN,
      hasAdminPassword: !!process.env.ADMIN_PASSWORD,
      hasSessionSecret: !!process.env.SESSION_SECRET,
      vercelEnv: process.env.VERCEL_ENV || "غير معروف",
      region: process.env.VERCEL_REGION || "غير معروف",
      deploymentUrl: process.env.VERCEL_URL || "غير معروف",
    });
  }
  // شعار فريق كصورة حقيقية (مخزَّنة مؤقتًا في المتصفح بشدة عند وجود ?v=)
  if (p[0] === "logo" && p.length === 2) {
    const data = await getData();
    const t = (data.teams || []).find((x) => x.id === p[1]);
    const m = (t?.logo || "").match(/^data:([^;,]+);base64,(.*)$/);
    if (!m) return new Response(null, { status: 404 });
    const buf = Buffer.from(m[2], "base64");
    const versioned = !!new URL(req.url).searchParams.get("v");
    return new Response(buf, {
      headers: {
        "Content-Type": m[1],
        "Content-Length": String(buf.length),
        "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=60",
      },
    });
  }
  // بثّ مقطع صوتي كملف حقيقي مع دعم Range (ضروري لتشغيل الصوت على آيفون/سفاري)
  if (p[0] === "sounds" && p.length === 2) {
    const clips = await getSoundClips();
    const m = (clips[p[1]] || "").match(/^data:([^;,]+)(?:;[^,]*)?;base64,(.*)$/);
    if (!m) return fail("غير موجود", 404);
    const buf = Buffer.from(m[2], "base64");
    const total = buf.length;
    const versioned = !!new URL(req.url).searchParams.get("v");
    const headers = {
      "Content-Type": m[1],
      "Accept-Ranges": "bytes",
      "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "no-store",
    };
    const r = (req.headers.get("range") || "").match(/bytes=(\d*)-(\d*)/);
    if (r) {
      const start = r[1] === "" ? Math.max(0, total - Number(r[2])) : Number(r[1]);
      const end = r[1] !== "" && r[2] !== "" ? Math.min(Number(r[2]), total - 1) : total - 1;
      if (!(start >= 0 && start <= end)) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
      }
      return new Response(buf.subarray(start, end + 1), {
        status: 206,
        headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${total}`, "Content-Length": String(end - start + 1) },
      });
    }
    return new Response(buf, { headers: { ...headers, "Content-Length": String(total) } });
  }
  return fail("غير موجود", 404);
}

/* =========================== POST =========================== */
export async function POST(req, ctx) {
  try {
    return await serialize(() => handlePOST(req, ctx));
  } catch (e) {
    return fail(e.message || "حدث خطأ غير متوقع في الخادم", 500);
  }
}

async function handlePOST(req, { params }) {
  const p = params.path || [];
  const seg = p.join("/");
  const authFail = await requireAuth(req, seg);
  if (authFail) return authFail;

  // ---- حفظ مقطع صوتي مخصّص لحدث معيّن (هدف / تصدٍّ / إنذار / طرد) ----
  // يصل كنص Base64 عادي ضمن JSON، ويُحفظ مباشرة في نفس قاعدة البيانات
  // المستخدَمة لبيانات الدوري — بدون أي خدمة تخزين ملفات منفصلة.
  if (seg === "sounds/save") {
    const SOUND_TYPES = ["goal", "save", "yellow", "red", "fulltime"];
    try {
      const { type, dataUrl } = await readBody(req);
      if (!SOUND_TYPES.includes(type)) return fail("نوع الحدث غير معروف");
      if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:audio")) {
        return fail("الملف المُرسَل ليس مقطعًا صوتيًا صالحًا");
      }
      // سقف أمان لحجم القيمة المخزَّنة في قاعدة البيانات (حوالي 2 ميجابايت بعد الترميز)
      if (dataUrl.length > 2 * 1024 * 1024) {
        return fail("المقطع كبير جدًا — استخدم مقطعًا أقصر أو بجودة أقل (أقل من 2 ميجابايت)");
      }
      const clips = await getSoundClips();
      clips[type] = dataUrl;
      await saveSoundClips(clips);
      return ok({ soundClips: clips });
    } catch (e) {
      return fail("تعذر حفظ المقطع الصوتي: " + e.message, 500);
    }
  }

  const body = await readBody(req);

  // ---- استعادة نسخة احتياطية (ملف) أو لقطة تلقائية ----
  if (seg === "backup/restore") {
    const clean = normalizeBackup(body.backup || body);
    if (!clean) return fail("ملف النسخة غير صالح (يجب أن يحتوي teams وgroups وmatches)");
    await snapshotData("قبل استعادة نسخة", { force: true });
    await saveData(clean);
    const sounds = body.backup?.sounds || body.sounds;
    if (sounds && typeof sounds === "object" && Object.keys(sounds).length) {
      await saveSoundClips(sounds);
    }
    return ok({ ok: true, teams: clean.teams.length, matches: clean.matches.length });
  }
  if (seg === "backup/restore-snapshot") {
    const list = await getSnapshots();
    const snap = list.find((s) => s.id === body.id);
    if (!snap) return fail("اللقطة غير موجودة", 404);
    const clean = normalizeBackup(snap.data);
    if (!clean) return fail("اللقطة تالفة", 500);
    await snapshotData("قبل استعادة لقطة", { force: true });
    await saveData(clean);
    return ok({ ok: true });
  }

  // ---- تسجيل الدخول / الخروج ----
  if (seg === "auth/login") {
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminPassword) {
      return fail(
        "لم يُحدَّد المشرف كلمة سر بعد. من إعدادات Vercel أضف متغير ADMIN_PASSWORD ثم أعد النشر.",
        500
      );
    }
    if (!body.password || body.password !== adminPassword) {
      return fail("كلمة السر غير صحيحة", 401);
    }
    const res = ok({ ok: true });
    res.headers.set("Set-Cookie", await makeSessionCookie());
    return res;
  }
  if (seg === "auth/logout") {
    const res = ok({ ok: true });
    res.headers.set("Set-Cookie", clearSessionCookie());
    return res;
  }

  // ---- إضافة فريق ----
  if (seg === "teams") {
    if (!body.name?.trim()) return fail("اسم الفريق مطلوب");
    const logoErr = checkLogo(body.logo);
    if (logoErr) return fail(logoErr);
    const data = await getData();
    const team = {
      id: uid("t"),
      name: body.name.trim(),
      group: body.group || null,
      logo: body.logo || "",
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      gf: 0,
      ga: 0,
      points: 0,
      players: [],
    };
    data.teams.push(team);
    await saveData(data);
    return ok(team, { status: 201 });
  }

  // ---- إضافة لاعب لقائمة فريق ----
  if (seg === "players") {
    const { teamId, name } = body;
    if (!name?.trim()) return fail("اسم اللاعب مطلوب");
    const data = await getData();
    const team = data.teams.find((t) => t.id === teamId);
    if (!team) return fail("الفريق غير موجود", 404);
    if (!team.players) team.players = [];
    const player = { id: uid("p"), name: name.trim() };
    team.players.push(player);
    await saveData(data);
    return ok(player, { status: 201 });
  }

  // ---- إضافة مجموعة ----
  if (seg === "groups") {
    if (!body.name?.trim()) return fail("اسم المجموعة مطلوب");
    const data = await getData();
    const group = { id: uid("g"), name: body.name.trim(), teamIds: [] };
    data.groups.push(group);
    await saveData(data);
    return ok(group, { status: 201 });
  }

  // ---- إضافة مباراة يدويًا (تحكم كامل: يمكن إضافتها لأي مجموعة أو كمباراة إقصائية) ----
  if (seg === "matches") {
    const { stage = "group", group = null, round = 1, teamA, teamB, date = "", time = "", venue = "" } = body;
    if (!teamA || !teamB || teamA === teamB) return fail("اختر فريقين مختلفين");
    const data = await getData();
    const match = {
      id: uid("m"),
      stage,
      group,
      round,
      teamA,
      teamB,
      scoreA: null,
      scoreB: null,
      played: false,
      date,
      time,
      venue,
      winner: null,
      events: [],
      notes: "",
      motm: null,
      lineups: { A: { starting: [], subs: [] }, B: { starting: [], subs: [] } },
      clock: { running: false, totalSeconds: 900, remainingSeconds: 900, startedAt: null },
    };
    data.matches.push(match);
    await saveData(data);
    return ok(match, { status: 201 });
  }

  // ---- قرعة المجموعات ----
  if (seg === "draw/groups") {
    const { doubleRound = true, generateMatches = true } = body;
    const data = await getData();
    if (data.groups.length < 1) return fail("أنشئ مجموعات أولًا قبل القرعة");
    if (data.teams.length < data.groups.length)
      return fail("عدد الفرق أقل من عدد المجموعات");

    await snapshotData("قبل قرعة المجموعات", { force: true });
    const assignment = drawGroups(data.teams, data.groups);
    data.teams = data.teams.map((t) => ({ ...t, group: assignment[t.id] || null }));
    data.groups = data.groups.map((g) => ({
      ...g,
      teamIds: data.teams.filter((t) => t.group === g.id).map((t) => t.id),
    }));

    data.matches = data.matches.filter((m) => m.stage !== "group");
    if (generateMatches) {
      data.groups.forEach((g) => {
        data.matches.push(...generateGroupMatches(data.teams, g.id, doubleRound));
      });
    }
    await saveData(data);
    return ok(data);
  }

  // ---- قرعة دور إقصائي ----
  if (seg === "knockout/draw") {
    const { teamIds, roundName } = body;
    if (!Array.isArray(teamIds) || teamIds.length < 2) return fail("اختر فريقين على الأقل");
    if (!roundName?.trim()) return fail("أدخل اسم الدور");
    const data = await getData();
    const newMatches = drawKnockoutRound(teamIds, roundName.trim());
    data.matches.push(...newMatches);
    await saveData(data);
    return ok(newMatches, { status: 201 });
  }

  // ---- إعادة حساب نقاط الفرق من نتائج المباريات ----
  if (seg === "recalc") {
    const data = await getData();
    data.groups.forEach((g) => {
      const table = computeStandings(data.teams, data.matches, g.id);
      table.forEach((row) => {
        const t = data.teams.find((t) => t.id === row.id);
        if (t) Object.assign(t, {
          played: row.played, won: row.won, drawn: row.drawn,
          lost: row.lost, gf: row.gf, ga: row.ga, points: row.points,
        });
      });
    });
    await saveData(data);
    return ok(data);
  }

  // ---- أرشفة الموسم الحالي وبدء موسم جديد ----
  if (seg === "season/archive") {
    const data = await getData();
    if (data.teams.length === 0) return fail("لا يوجد شيء لأرشفته بعد");
    await snapshotData("قبل أرشفة الموسم", { force: true });
    const archive = {
      id: uid("arc"),
      label: body.label?.trim() || data.settings?.season || "موسم",
      archivedAt: new Date().toISOString(),
      settings: data.settings,
      teams: data.teams,
      groups: data.groups,
      matches: data.matches,
    };
    const fresh = defaultData();
    fresh.archives = [...(data.archives || []), archive];
    fresh.settings.leagueName = data.settings?.leagueName || fresh.settings.leagueName;
    await saveData(fresh);
    return ok(fresh);
  }

  // ---- إعادة ضبط كاملة (مع الحفاظ على أرشيف المواسم السابقة) ----
  if (seg === "reset") {
    await snapshotData("قبل إعادة الضبط", { force: true });
    const data = await getData();
    const fresh = defaultData();
    fresh.archives = data.archives || [];
    await saveData(fresh);
    return ok(fresh);
  }

  return fail("غير موجود", 404);
}

/* =========================== PUT =========================== */
export async function PUT(req, ctx) {
  try {
    return await serialize(() => handlePUT(req, ctx));
  } catch (e) {
    return fail(e.message || "حدث خطأ غير متوقع في الخادم", 500);
  }
}

async function handlePUT(req, { params }) {
  const p = params.path || [];
  const authFail = await requireAuth(req, p.join("/"));
  if (authFail) return authFail;
  const body = await readBody(req);
  const data = await getData();

  if (p[0] === "data" && p.length === 1) {
    data.settings = { ...data.settings, ...body };
    await saveData(data);
    return ok(data);
  }

  if (p[0] === "teams" && p.length === 2) {
    const t = data.teams.find((t) => t.id === p[1]);
    if (!t) return fail("الفريق غير موجود", 404);
    if ("logo" in body) {
      const logoErr = checkLogo(body.logo);
      if (logoErr) return fail(logoErr);
    }
    const allowed = ["name", "group", "logo", "played", "won", "drawn", "lost", "gf", "ga", "points", "players", "captainId"];
    allowed.forEach((k) => { if (k in body) t[k] = body[k]; });
    await saveData(data);
    return ok(t);
  }

  if (p[0] === "groups" && p.length === 2) {
    const g = data.groups.find((g) => g.id === p[1]);
    if (!g) return fail("المجموعة غير موجودة", 404);
    if ("name" in body) g.name = body.name;
    await saveData(data);
    return ok(g);
  }

  if (p[0] === "matches" && p.length === 2) {
    const m = data.matches.find((m) => m.id === p[1]);
    if (!m) return fail("المباراة غير موجودة", 404);
    ["scoreA", "scoreB", "played", "date", "time", "round", "winner", "events", "notes", "venue", "motm", "lineups", "clock"].forEach((k) => {
      if (k in body) m[k] = body[k];
    });
    // عند تعادل النتيجة (مثلًا بعد إلغاء هدف) نُلغي الفائز القديم ما لم يُحدَّد يدويًا
    if (("scoreA" in body || "scoreB" in body) && !("winner" in body) && m.scoreA !== null && m.scoreA === m.scoreB) {
      m.winner = null;
    }
    if (m.stage === "knockout" && m.played && m.scoreA !== null && m.scoreB !== null) {
      if (m.scoreA > m.scoreB) m.winner = m.teamA;
      else if (m.scoreB > m.scoreA) m.winner = m.teamB;
    }
    // تحديث فوري لنقاط الفرق في المجموعة فور حفظ النتيجة (بدون الحاجة لزر تحديث يدوي)
    if (m.stage === "group" && m.group) {
      const table = computeStandings(data.teams, data.matches, m.group);
      table.forEach((row) => {
        const t = data.teams.find((t) => t.id === row.id);
        if (t) Object.assign(t, {
          played: row.played, won: row.won, drawn: row.drawn,
          lost: row.lost, gf: row.gf, ga: row.ga, points: row.points,
        });
      });
    }
    await saveData(data);
    return ok(m);
  }

  return fail("غير موجود", 404);
}

/* =========================== DELETE =========================== */
export async function DELETE(req, ctx) {
  try {
    return await serialize(() => handleDELETE(req, ctx));
  } catch (e) {
    return fail(e.message || "حدث خطأ غير متوقع في الخادم", 500);
  }
}

async function handleDELETE(req, { params }) {
  const p = params.path || [];
  const authFail = await requireAuth(req, p.join("/"));
  if (authFail) return authFail;

  if (p[0] === "sounds" && p.length === 2) {
    const clips = await getSoundClips();
    delete clips[p[1]];
    await saveSoundClips(clips);
    return ok({ ok: true, soundClips: clips });
  }

  const data = await getData();

  if (p[0] === "players" && p.length === 3) {
    const team = data.teams.find((t) => t.id === p[1]);
    if (!team) return fail("الفريق غير موجود", 404);
    team.players = (team.players || []).filter((pl) => pl.id !== p[2]);
    await saveData(data);
    return ok({ ok: true });
  }

  if (p[0] === "teams" && p.length === 2) {
    await snapshotData("قبل حذف فريق");
    data.teams = data.teams.filter((t) => t.id !== p[1]);
    data.groups.forEach((g) => { g.teamIds = g.teamIds.filter((id) => id !== p[1]); });
    data.matches = data.matches.filter((m) => m.teamA !== p[1] && m.teamB !== p[1]);
    await saveData(data);
    return ok({ ok: true });
  }

  if (p[0] === "groups" && p.length === 2) {
    await snapshotData("قبل حذف مجموعة");
    data.groups = data.groups.filter((g) => g.id !== p[1]);
    data.teams.forEach((t) => { if (t.group === p[1]) t.group = null; });
    data.matches = data.matches.filter((m) => m.group !== p[1]);
    await saveData(data);
    return ok({ ok: true });
  }

  if (p[0] === "matches" && p.length === 2) {
    data.matches = data.matches.filter((m) => m.id !== p[1]);
    await saveData(data);
    return ok({ ok: true });
  }

  return fail("غير موجود", 404);
}
