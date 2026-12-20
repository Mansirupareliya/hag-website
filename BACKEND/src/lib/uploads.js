/* save a photo sent as a data: URL (the browser shrinks it to WebP first) */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { UPLOAD_DIR } from "../config.js";
import { bad } from "./http.js";

export function saveImage(dataUrl, { prefix = "", maxMb = 6 } = {}) {
  const m = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m) throw bad("Upload a JPG, PNG or WebP photo");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > maxMb * 1024 * 1024) throw bad(`Photo is too big (max ${maxMb} MB)`);
  // check the file really is the image type it claims to be
  const isWebp = buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP";
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const ext = isWebp ? "webp" : isJpg ? "jpg" : isPng ? "png" : null;
  if (!ext) throw bad("That file isn't a valid photo");
  const name = `${prefix}${Date.now().toString(36)}-${crypto.randomBytes(5).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return `/uploads/${name}`;
}
