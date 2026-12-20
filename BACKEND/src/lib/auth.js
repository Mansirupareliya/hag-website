/* =========================================================
   Passwords (scrypt) + login sessions (signed JWT in an httpOnly cookie)
   ========================================================= */
import crypto from "node:crypto";
import { promisify } from "node:util";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { db } from "../db.js";
import { HttpError } from "./http.js";

const scrypt = promisify(crypto.scrypt);
const COOKIE = "hag_token";

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}
export async function checkPassword(password, stored) {
  const [kind, saltHex, keyHex] = String(stored).split("$");
  if (kind !== "scrypt" || !saltHex || !keyHex) return false;
  const key = await scrypt(password, Buffer.from(saltHex, "hex"), 64);
  const want = Buffer.from(keyHex, "hex");
  return want.length === key.length && crypto.timingSafeEqual(want, key);
}

export const publicUser = (u) => u && { id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, joined: u.created_at };

export function startSession(res, user, remember = true) {
  const days = remember ? 30 : 1;
  const token = jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: `${days}d` });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.production,
    path: "/",
    ...(remember ? { maxAge: days * 864e5 } : {}),     // not remembered = ends when the browser closes
  });
}
export function endSession(res) {
  res.clearCookie(COOKIE, { path: "/", httpOnly: true, sameSite: "lax", secure: config.production });
}

/* adds req.user when a valid cookie is present (never blocks) */
export async function readUser(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    let sub = null;
    try { sub = jwt.verify(token, config.jwtSecret).sub; } catch {}
    req.user = Number.isInteger(sub) ? (await db.prepare("SELECT * FROM users WHERE id = ?").get(sub)) || null : null;
  }
  next();
}
export function requireUser(req, _res, next) {
  if (!req.user) return next(new HttpError(401, "Please log in"));
  next();
}
export function requireAdmin(req, _res, next) {
  if (!req.user) return next(new HttpError(401, "Please log in"));
  if (req.user.role !== "admin") return next(new HttpError(403, "Admins only"));
  next();
}
