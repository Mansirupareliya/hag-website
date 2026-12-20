/* /api/auth — sign up, log in, log out, who am I */
import { Router } from "express";
import { db } from "../db.js";
import { hashPassword, checkPassword, startSession, endSession, publicUser, requireUser } from "../lib/auth.js";
import { HttpError, bad, email, phone, text, clean } from "../lib/http.js";

const r = Router();

r.post("/signup", async (req, res) => {
  const name = text(req.body.name, "name", { min: 2, max: 80, label: "name" });
  const mail = email(req.body.email);
  const mobile = phone(req.body.phone);
  const password = typeof req.body.password === "string" ? req.body.password : "";
  if (password.length < 8 || !/\d/.test(password) || password.length > 128)
    throw bad("Use at least 8 characters with a number", { field: "password" });
  if (await db.prepare("SELECT 1 FROM users WHERE email = ?").get(mail))
    throw new HttpError(409, "An account with this email already exists — log in instead", { field: "email" });

  const hash = await hashPassword(password);
  // ON CONFLICT: two sign-ups with the same email at the same moment → the second gets the "already exists" message
  const user = await db.prepare("INSERT INTO users (name, email, phone, password_hash) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING RETURNING *")
    .get(name, mail, mobile, hash);
  if (!user) throw new HttpError(409, "An account with this email already exists — log in instead", { field: "email" });
  startSession(res, user, true);
  res.status(201).json({ user: publicUser(user) });
});

r.post("/login", async (req, res) => {
  const mail = clean(req.body.email, 254).toLowerCase();
  const password = typeof req.body.password === "string" ? req.body.password : "";
  const user = await db.prepare("SELECT * FROM users WHERE email = ?").get(mail);
  // same message either way, so nobody can find out which emails have accounts
  if (!user || !(await checkPassword(password, user.password_hash)))
    throw new HttpError(401, "Email or password is incorrect");
  startSession(res, user, req.body.remember !== false);
  res.json({ user: publicUser(user) });
});

r.post("/logout", (_req, res) => {
  endSession(res);
  res.json({ ok: true });
});

r.get("/me", (req, res) => res.json({ user: publicUser(req.user) || null }));

r.patch("/me", requireUser, async (req, res) => {
  const name = req.body.name !== undefined ? text(req.body.name, "name", { min: 2, max: 80, label: "name" }) : req.user.name;
  const mobile = req.body.phone !== undefined ? phone(req.body.phone) : req.user.phone;
  const user = await db.prepare("UPDATE users SET name = ?, phone = ? WHERE id = ? RETURNING *").get(name, mobile, req.user.id);
  res.json({ user: publicUser(user) });
});

export default r;
