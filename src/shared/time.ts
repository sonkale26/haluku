/** Saniyeyi "m:ss" ya da "s:dd:ss" biçiminde yazar; kesirli saniyede bir ondalık gösterir. */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const tenths = Math.round(seconds * 10);
  const whole = Math.floor(tenths / 10);
  const fraction = tenths % 10;
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const ss = String(s).padStart(2, "0") + (fraction ? `.${fraction}` : "");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** İzleyiciye gösterilen saat: tam saniye. */
export function formatClock(seconds: number): string {
  return formatTime(Math.floor(Math.max(0, seconds)));
}

/**
 * "95", "95.5", "95,5", "1:35", "1:35.5", "1:02:03" gibi girişleri saniyeye çevirir.
 * Geçersiz girişte null döner.
 */
export function parseTime(input: string): number | null {
  const text = input.trim().replace(",", ".");
  if (!text) return null;
  const parts = text.split(":");
  if (parts.length > 3) return null;
  let total = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const isLast = i === parts.length - 1;
    const pattern = isLast ? /^\d+(\.\d+)?$/ : /^\d+$/;
    if (!pattern.test(part)) return null;
    const value = Number(part);
    if (i > 0 && value >= 60) return null;
    total = total * 60 + value;
  }
  return Math.round(total * 10) / 10;
}
