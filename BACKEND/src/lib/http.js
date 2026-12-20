/* small helpers for routes */
export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
export const bad = (msg, extra) => new HttpError(400, msg, extra);
export const notFound = (msg = "Not found") => new HttpError(404, msg);

/* ---------- input checks ---------- */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const clean = (v, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function email(v, field = "email") {
  const s = clean(v, 254).toLowerCase();
  if (!EMAIL.test(s)) throw bad("Enter a valid email", { field });
  return s;
}
export function phone(v, field = "phone") {
  const s = clean(v, 20).replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
  if (!/^[6-9]\d{9}$/.test(s)) throw bad("Enter a 10-digit mobile number", { field });
  return s;
}
export function text(v, field, { min = 1, max = 200, label = field } = {}) {
  const s = clean(v, max);
  if (s.length < min) throw bad(`Please enter your ${label}`, { field });
  return s;
}
export function oneOf(v, list, field) {
  if (!list.includes(v)) throw bad(`Invalid ${field}`, { field });
  return v;
}
export function int(v, field, { min = 0, max = 1e9 } = {}) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`Invalid ${field}`, { field });
  return n;
}
