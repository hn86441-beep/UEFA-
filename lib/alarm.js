// منبّه نهاية المباراة: صافرة متقطعة بصوت اصطناعي (Web Audio) بدون أي ملف صوتي،
// ومعها اهتزاز على الهواتف التي تدعمه. المدة الافتراضية 5 ثوانٍ.
let ctx = null;

function getCtx() {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  return ctx;
}

// استدعِها داخل ضغطة/لمسة مستخدم حتى يسمح المتصفح بالصوت لاحقًا (خصوصًا آيفون)
export function primeAudio() {
  const c = getCtx();
  if (c && c.state === "suspended") c.resume().catch(() => {});
}

// تعيد دالة إيقاف
export function playAlarm(ms = 5000) {
  const c = getCtx();
  if (!c) return () => {};
  c.resume?.().catch(() => {});
  const dur = ms / 1000;
  const t0 = c.currentTime + 0.03;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.connect(c.destination);

  const osc = c.createOscillator();
  osc.type = "square";
  osc.connect(gain);

  // نغمتان متناوبتان كل 0.25 ثانية، وكل نغمة لها بداية ونهاية ناعمتان لتفادي الطقطقة
  const step = 0.25;
  const beeps = Math.floor(dur / step);
  for (let i = 0; i < beeps; i++) {
    const tb = t0 + i * step;
    osc.frequency.setValueAtTime(i % 2 ? 740 : 988, tb);
    gain.gain.setValueAtTime(0.0001, tb);
    gain.gain.linearRampToValueAtTime(0.35, tb + 0.015);
    gain.gain.setValueAtTime(0.35, tb + 0.17);
    gain.gain.linearRampToValueAtTime(0.0001, tb + 0.21);
  }
  osc.start(t0);
  osc.stop(t0 + dur);

  try {
    const pattern = [];
    for (let i = 0; i < beeps / 2; i++) pattern.push(300, 200);
    navigator.vibrate?.(pattern);
  } catch {}

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    try {
      osc.stop();
    } catch {}
    try {
      navigator.vibrate?.(0);
    } catch {}
  };
}
