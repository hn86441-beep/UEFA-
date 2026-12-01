"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import TeamLogo from "./TeamLogo";

const P = 280; // حجم المعاينة بالبكسل
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const isBg = (r, g, b, a) => a < 12 || (r > 232 && g > 232 && b > 232);

// يجهّز الصورة: يصغّرها، ويزيل الخلفية البيضاء الخارجية فقط (البيضاء داخل الدرع تبقى)، ثم يقصّ الحواف الفارغة
function prepare(img, removeBg) {
  const k = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  if (!removeBg) return c;

  const id = g.getImageData(0, 0, w, h);
  const d = id.data;
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let sp = 0;
  const push = (i) => {
    if (seen[i]) return;
    const p = i * 4;
    if (!isBg(d[p], d[p + 1], d[p + 2], d[p + 3])) return;
    seen[i] = 1;
    stack[sp++] = i;
  };
  for (let i = 0; i < w; i++) {
    push(i);
    push((h - 1) * w + i);
  }
  for (let j = 0; j < h; j++) {
    push(j * w);
    push(j * w + w - 1);
  }
  while (sp) {
    const i = stack[--sp];
    d[i * 4 + 3] = 0;
    const xx = i % w;
    const yy = (i / w) | 0;
    if (xx > 0) push(i - 1);
    if (xx < w - 1) push(i + 1);
    if (yy > 0) push(i - w);
    if (yy < h - 1) push(i + w);
  }
  g.putImageData(id, 0, 0);

  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return c;
  const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.02);
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(w - 1, maxX + pad);
  maxY = Math.min(h - 1, maxY + pad);
  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const out = document.createElement("canvas");
  out.width = cw;
  out.height = ch;
  out.getContext("2d").drawImage(c, minX, minY, cw, ch, 0, 0, cw, ch);
  return out;
}

function LogoEditor({ file, onCancel, onDone }) {
  const [img, setImg] = useState(null);
  const [removeBg, setRemoveBg] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const [ready, setReady] = useState(0);
  const cv = useRef(null);
  const src = useRef(null);
  const pointers = useRef(new Map());

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => setImg(im);
    im.onerror = () => onCancel("تعذّر قراءة الصورة، جرّب صورة أخرى");
    im.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!img) return;
    src.current = prepare(img, removeBg);
    setReady((n) => n + 1);
  }, [img, removeBg]);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  const draw = useCallback(
    (ctx, size) => {
      const s = src.current;
      if (!s) return;
      const f = size / P;
      const base = Math.min(P / s.width, P / s.height) * 0.92;
      const dw = s.width * base * zoom * f;
      const dh = s.height * base * zoom * f;
      ctx.clearRect(0, 0, size, size);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(s, size / 2 - dw / 2 + off.x * f, size / 2 - dh / 2 + off.y * f, dw, dh);
    },
    [zoom, off]
  );

  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    draw(c.getContext("2d"), P * 2);
  }, [draw, ready]);

  function autoFit() {
    setRemoveBg(true);
    setZoom(1);
    setOff({ x: 0, y: 0 });
  }

  function confirm() {
    for (const size of [256, 192, 128]) {
      const c = document.createElement("canvas");
      c.width = c.height = size;
      draw(c.getContext("2d"), size);
      let url = c.toDataURL("image/webp", 0.9);
      if (!url.startsWith("data:image/webp")) url = c.toDataURL("image/png");
      if (url.length < 110000) return onDone(url);
    }
    onCancel("حجم الصورة كبير بعد المعالجة، جرّب صورة أبسط");
  }

  const onDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onMove = (e) => {
    const p = pointers.current.get(e.pointerId);
    if (!p) return;
    if (pointers.current.size === 2) {
      const before = [...pointers.current.values()];
      const d0 = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y);
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = [...pointers.current.values()];
      const d1 = Math.hypot(after[0].x - after[1].x, after[0].y - after[1].y);
      if (d0 > 0) setZoom((z) => clamp((z * d1) / d0, 0.3, 4));
    } else {
      setOff((o) => ({ x: o.x + e.clientX - p.x, y: o.y + e.clientY - p.y }));
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
  };
  const onUp = (e) => pointers.current.delete(e.pointerId);

  return (
    <div className="fixed inset-0 z-[1000] bg-black/85 flex items-end sm:items-center justify-center overflow-y-auto">
      <div
        className="w-full max-w-sm max-h-[100dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#0b0f24] border border-gold/25 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        <p className="font-display text-xl text-gold2 text-center mb-3">ضبط الشعار</p>

        <div
          className="mx-auto rounded-2xl overflow-hidden border border-white/15 relative"
          style={{
            width: P,
            height: P,
            maxWidth: "100%",
            backgroundColor: "#141a38",
            backgroundImage: "conic-gradient(#1d2550 25%, #141a38 0 50%, #1d2550 0 75%, #141a38 0)",
            backgroundSize: "20px 20px",
          }}
        >
          {!img && <div className="absolute inset-0 skeleton" />}
          <canvas
            ref={cv}
            width={P * 2}
            height={P * 2}
            style={{ width: "100%", height: "100%", touchAction: "none", cursor: "grab" }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onWheel={(e) => setZoom((z) => clamp(z * (e.deltaY < 0 ? 1.06 : 0.94), 0.3, 4))}
          />
        </div>
        <p className="text-[11px] text-white/40 text-center mt-2">اسحب لتحريك الشعار — وبإصبعين أو بالشريط للتكبير</p>

        <div className="flex items-center gap-3 mt-3" dir="ltr">
          <span className="text-white/40 text-sm">−</span>
          <input
            type="range"
            min="0.3"
            max="3"
            step="0.01"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="flex-1 accent-[#d4af37] h-8"
            aria-label="التكبير"
          />
          <span className="text-white/40 text-sm">+</span>
        </div>

        <label className="flex items-center gap-2 text-xs text-white/60 mt-2">
          <input type="checkbox" checked={removeBg} onChange={(e) => setRemoveBg(e.target.checked)} />
          إزالة الخلفية البيضاء وقصّ الحواف تلقائيًا
        </label>

        <div className="grid grid-cols-3 gap-2 mt-4">
          <button onClick={autoFit} className="py-3 rounded-xl border border-gold/40 text-gold2 text-sm font-bold active:scale-95 transition">✨ ضبط تلقائي</button>
          <button onClick={() => onCancel()} className="py-3 rounded-xl border border-white/15 text-white/60 text-sm active:scale-95 transition">إلغاء</button>
          <button onClick={confirm} disabled={!img} className="py-3 rounded-xl bg-gold text-black text-sm font-bold active:scale-95 transition disabled:opacity-40">اعتماد</button>
        </div>
      </div>
    </div>
  );
}

// زر الشعار: ضغطة واحدة ← اختيار صورة ← ضبط ← حفظ
export default function LogoPicker({ team, value, name, onChange, size = 56 }) {
  const inp = useRef(null);
  const [file, setFile] = useState(null);
  const [err, setErr] = useState("");
  const [local, setLocal] = useState(null);
  useEffect(() => setLocal(null), [team?.logo]);

  const shown = local ?? (value !== undefined ? value : team?.logo);
  const preview = { logo: shown, name: team?.name ?? name };

  return (
    <div className="shrink-0 text-center">
      <button
        type="button"
        onClick={() => inp.current?.click()}
        className="relative block rounded-2xl p-1.5 border border-dashed border-gold/40 hover:border-gold bg-black/20 active:scale-95 transition"
        aria-label="رفع شعار الفريق"
      >
        <TeamLogo team={preview} size={size} />
        <span className="absolute -bottom-1.5 -start-1.5 w-6 h-6 rounded-full bg-gold text-black text-[12px] flex items-center justify-center shadow">📷</span>
      </button>
      <input
        ref={inp}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (!f.type.startsWith("image/")) return setErr("اختر ملف صورة");
          if (f.size > 15 * 1024 * 1024) return setErr("الصورة كبيرة جدًا (الحد 15 ميجابايت)");
          setErr("");
          setFile(f);
        }}
      />
      <button type="button" onClick={() => inp.current?.click()} className="block mx-auto mt-1.5 text-[11px] font-bold text-gold2">
        {shown ? "تغيير الشعار" : "رفع شعار"}
      </button>
      {shown ? (
        <button
          type="button"
          onClick={() => {
            setLocal("");
            onChange("");
          }}
          className="block mx-auto mt-2 text-[10px] text-red-300/70 hover:text-red-300"
        >
          إزالة
        </button>
      ) : null}
      {err && <p className="text-[10px] text-red-300 mt-1 max-w-[90px]">{err}</p>}
      {file &&
        createPortal(
          <LogoEditor
            file={file}
            onCancel={(m) => {
              setFile(null);
              if (typeof m === "string" && m) setErr(m);
            }}
            onDone={(url) => {
              setFile(null);
              setLocal(url);
              onChange(url);
            }}
          />,
          document.body
        )}
    </div>
  );
}
