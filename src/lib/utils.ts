import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format, formatDistanceToNowStrict, parseISO } from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const DAY_MS = 86_400_000;

export function daysBetween(a: Date | string, b: Date | string) {
  const da = typeof a === "string" ? new Date(a) : a;
  const dbb = typeof b === "string" ? new Date(b) : b;
  return Math.floor((dbb.getTime() - da.getTime()) / DAY_MS);
}

export function addDays(d: Date, n: number) {
  return new Date(d.getTime() + n * DAY_MS);
}

export function fmtDate(iso: string | null | undefined, pattern = "dd MMM yyyy") {
  if (!iso) return "—";
  try {
    return format(parseISO(iso), pattern);
  } catch {
    return "—";
  }
}

export function fmtDateTime(iso: string | null | undefined) {
  return fmtDate(iso, "dd MMM yyyy, HH:mm");
}

export function fmtRelative(iso: string | null | undefined) {
  if (!iso) return "—";
  try {
    return formatDistanceToNowStrict(parseISO(iso), { addSuffix: true });
  } catch {
    return "—";
  }
}

export function pct(n: number | null | undefined, digits = 0) {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return `${n.toFixed(digits)}%`;
}

export function num(n: number) {
  return new Intl.NumberFormat("en-IN").format(n);
}

export function ratio(part: number, whole: number) {
  return whole > 0 ? (part / whole) * 100 : 0;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`.toUpperCase();
}

/** Next sequential id like L-10001 based on the highest numeric suffix in the list. */
export function nextSeqId(list: { id: string }[], prefix: string, start: number) {
  let max = start - 1;
  for (const r of list) {
    const m = r.id.match(/(\d+)$/);
    if (m && r.id.startsWith(prefix)) max = Math.max(max, parseInt(m[1]!, 10));
  }
  return `${prefix}-${max + 1}`;
}

export function fullName(l: { firstName: string; lastName: string }) {
  return `${l.firstName} ${l.lastName}`.trim();
}

export function groupBy<T, K extends string | number>(arr: T[], key: (t: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const item of arr) {
    const k = key(item);
    const list = m.get(k);
    if (list) list.push(item);
    else m.set(k, [item]);
  }
  return m;
}

export function average(nums: number[]) {
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
}

export function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function isValidPhone(phone: string) {
  const digits = phone.replace(/[^\d]/g, "");
  return digits.length >= 10 && digits.length <= 13;
}

export function normalizePhone(phone: string) {
  return phone.replace(/[^\d]/g, "").slice(-10);
}

export function fillTemplate(text: string, vars: Record<string, string>) {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => vars[k] ?? `{{${k}}}`);
}
