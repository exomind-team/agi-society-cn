// Minimal apr1 (Apache MD5-crypt) implementation for .htpasswd compatibility.
// No dependencies; used only by the local account service.
import crypto from "node:crypto";

const ITOA64 = "./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const MAGIC = "$apr1$";

function to64(value, count) {
  let out = "";
  let v = value >>> 0;
  for (let i = 0; i < count; i++) {
    out += ITOA64[v & 0x3f];
    v >>>= 6;
  }
  return out;
}

function md5(parts) {
  const hash = crypto.createHash("md5");
  for (const part of parts) hash.update(part);
  return hash.digest();
}

function randomSalt() {
  return crypto.randomBytes(6).toString("base64url").slice(0, 8).replace(/[^A-Za-z0-9./]/g, "a");
}

export function apr1(password, salt = randomSalt()) {
  const cleanSalt = String(salt).slice(0, 8).replace(/\$/g, "");
  const pw = Buffer.from(String(password), "utf8");
  const sl = Buffer.from(cleanSalt, "utf8");
  const magic = Buffer.from(MAGIC, "utf8");

  const initial = Buffer.concat([pw, magic, sl]);
  let final = md5([pw, sl, pw]);

  const ctx = [initial];
  for (let pl = pw.length; pl > 0; pl -= 16) {
    ctx.push(final.subarray(0, Math.min(pl, 16)));
  }
  for (let i = pw.length; i > 0; i >>>= 1) {
    ctx.push((i & 1) ? Buffer.from([0]) : pw.subarray(0, 1));
  }
  final = md5(ctx);

  for (let i = 0; i < 1000; i++) {
    const round = [];
    round.push((i & 1) ? pw : final);
    if (i % 3) round.push(sl);
    if (i % 7) round.push(pw);
    round.push((i & 1) ? final : pw);
    final = md5(round);
  }

  let out = "";
  out += to64((final[0] << 16) | (final[6] << 8) | final[12], 4);
  out += to64((final[1] << 16) | (final[7] << 8) | final[13], 4);
  out += to64((final[2] << 16) | (final[8] << 8) | final[14], 4);
  out += to64((final[3] << 16) | (final[9] << 8) | final[15], 4);
  out += to64((final[4] << 16) | (final[10] << 8) | final[5], 4);
  out += to64(final[11], 2);
  return `${MAGIC}${cleanSalt}$${out}`;
}

export function isApr1(hash) {
  return typeof hash === "string" && /^\$apr1\$[^$]{0,8}\$[./0-9A-Za-z]{22}$/.test(hash);
}

export function verifyPassword(password, storedHash) {
  if (!isApr1(storedHash)) return false;
  const salt = storedHash.slice(MAGIC.length, storedHash.indexOf("$", MAGIC.length));
  const candidate = apr1(password, salt);
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(String(storedHash), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function parseHtpasswd(text) {
  const users = new Map();
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const index = line.indexOf(":");
    if (index <= 0) continue;
    users.set(line.slice(0, index), line.slice(index + 1));
  }
  return users;
}

export function formatHtpasswd(users) {
  return [...users.entries()].map(([user, hash]) => `${user}:${hash}`).join("\n") + "\n";
}

export const PASSWORD_POLICY = {
  min: 12,
  max: 200,
};

export function checkPasswordPolicy(currentPassword, newPassword, confirmPassword) {
  if (typeof currentPassword !== "string" || !currentPassword) return "请输入当前密码。";
  if (typeof newPassword !== "string" || typeof confirmPassword !== "string") return "请输入新密码并确认。";
  if (newPassword !== confirmPassword) return "两次输入的新密码不一致。";
  if (newPassword.length < PASSWORD_POLICY.min) return `新密码至少 ${PASSWORD_POLICY.min} 个字符。`;
  if (newPassword.length > PASSWORD_POLICY.max) return `新密码最多 ${PASSWORD_POLICY.max} 个字符。`;
  if (newPassword !== newPassword.trim()) return "新密码首尾不能有空白字符。";
  if (newPassword === currentPassword) return "新密码不能与当前密码相同。";
  if (/[\x00-\x1f\x7f]/.test(newPassword)) return "新密码不能包含控制字符。";
  return null;
}
