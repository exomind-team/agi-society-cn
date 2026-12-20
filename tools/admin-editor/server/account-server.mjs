// Standalone online password-change service for the Nginx Basic Auth gate.
// It is not part of the content editor and has no content-store access.
// It only replaces the hash of the configured admin user; Nginx reloads the
// .htpasswd file on every request, so the change takes effect immediately.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  apr1, verifyPassword, checkPasswordPolicy
} from "./password.mjs";

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../web");
const BODY_LIMIT = 8 * 1024;
const MAX_INGRESS_PER_MINUTE = 30;
const WEB_FILES = new Map([
  ["/", "account.html"],
  ["/index.html", "account.html"],
  ["/account.html", "account.html"],
  ["/styles.css", "styles.css"],
  ["/account.js", "account.js"]
]);

function json(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(JSON.stringify(value));
}

function basicCredentials(req) {
  const header = req.headers.authorization || "";
  const match = /^Basic\s+(.+)$/i.exec(header);
  if (!match) return null;
  try {
    const decoded = Buffer.from(match[1], "base64").toString("utf8");
    const index = decoded.indexOf(":");
    if (index < 0) return null;
    return { user: decoded.slice(0, index), password: decoded.slice(index + 1) };
  } catch {
    return null;
  }
}

export function createAccountHandler({
  htpasswdPath,
  adminUser = "admin",
  origin,
  onChanged = null,
  now = () => Date.now()
} = {}) {
  if (!htpasswdPath) throw new Error("htpasswdPath is required");
  if (!origin) throw new Error("origin is required for the account service");
  const expected = new URL(origin);
  const ingress = new Map();

  function rateLimited(ip) {
    const t = now();
    const bucket = ingress.get(ip) || [];
    const fresh = bucket.filter(time => t - time < 60000);
    fresh.push(t);
    ingress.set(ip, fresh);
    return fresh.length > MAX_INGRESS_PER_MINUTE;
  }

  return async function handle(req, res) {
    if (req.headers.host !== expected.host
      || (req.headers.origin && req.headers.origin !== expected.origin)
      || (req.method === 'POST' && !req.headers.origin)
      || (req.method === 'POST' && req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
      return json(res, 403, {error: {code: 'ORIGIN_DENIED', message: '需要同源请求。'}});
    }
    const ip = req.socket.remoteAddress || "unknown";
    if (rateLimited(ip)) return json(res, 429, { error: { code: "RATE_LIMITED", message: "请求过于频繁，请稍后再试。" } });

    if (req.method === "GET" && WEB_FILES.has(req.url)) {
      const file = path.join(WEB_ROOT, WEB_FILES.get(req.url));
      const content = await fs.readFile(file);
      const type = file.endsWith(".css") ? "text/css" : file.endsWith(".js") ? "text/javascript" : "text/html";
      res.writeHead(200, {
        "Content-Type": `${type}; charset=utf-8`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
      });
      return res.end(content);
    }

    if (req.method !== "POST" || req.url !== "/api/password") {
      return json(res, 404, { error: { code: "NOT_FOUND", message: "找不到此资源。" } });
    }

    if ((req.headers["content-type"] || "").split(";")[0].trim() !== "application/json") {
      return json(res, 415, { error: { code: "CONTENT_TYPE", message: "需要 JSON 请求。" } });
    }

    const credentials = basicCredentials(req);
    if (!credentials || credentials.user !== adminUser) {
      return json(res, 401, { error: { code: "UNAUTHORIZED", message: "需要当前管理员登录。" } });
    }

    let bytes = 0;
    const chunks = [];
    for await (const chunk of req) {
      bytes += Buffer.byteLength(chunk);
      if (bytes > BODY_LIMIT) return json(res, 413, { error: { code: "REQUEST_TOO_LARGE", message: "请求过大。" } });
      chunks.push(chunk);
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return json(res, 400, { error: { code: "INVALID_JSON", message: "请求不是有效 JSON。" } });
    }

    const policy = checkPasswordPolicy(credentials.password, body?.newPassword, body?.confirmPassword);
    if (policy) return json(res, 400, { error: { code: "PASSWORD_POLICY", message: policy } });

    // Serialize the read/verify/replace operation across cooperating processes.
    // The private lock directory and replacement are on the same filesystem.
    const lock = `${htpasswdPath}.change-lock`;
    try {
      await fs.mkdir(lock, {mode: 0o700});
    } catch (error) {
      if (error.code === 'EEXIST') return json(res, 409, {error: {code: 'BUSY', message: '已有改密请求正在处理，请核对结果后重试。'}});
      throw error;
    }
    const temporary = path.join(lock, 'replacement');
    try {
      const stat = await fs.lstat(htpasswdPath);
      if (!stat.isFile()) throw new Error('Expected a regular account file');
      const original = await fs.readFile(htpasswdPath);
      const lines = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(original).split(/(\r?\n)/);
      const matches = lines.filter(line => line.startsWith(`${adminUser}:`));
      if (matches.length > 1) return json(res, 409, {error: {code: 'AMBIGUOUS_ACCOUNT', message: '账号记录重复，未更新。'}});
      const fields = matches[0]?.split(':');
      if (!fields || !verifyPassword(credentials.password, fields[1])) {
        return json(res, 401, { error: { code: 'BAD_CURRENT_PASSWORD', message: '当前密码不正确。' } });
      }
      fields[1] = apr1(body.newPassword);
      lines[lines.indexOf(matches[0])] = fields.join(':');
      await fs.writeFile(temporary, lines.join(''), {flag: 'wx', mode: stat.mode & 0o777});
      if (!(await fs.readFile(htpasswdPath)).equals(original)) {
        return json(res, 409, {error: {code: 'ACCOUNT_CHANGED', message: '账号文件已变化，请核对后重试。'}});
      }
      await fs.rename(temporary, htpasswdPath);
    } catch (error) {
      if (error.code === 'EBUSY' || error.code === 'EXDEV') {
        return json(res, 500, {error: {code: 'ATOMIC_WRITE_UNAVAILABLE', message: '当前部署方式无法原子替换密码文件；未修改旧密码。'}});
      }
      throw error;
    } finally {
      await fs.rm(temporary, {force: true}).catch(() => console.error('Account temporary file cleanup failed'));
      await fs.rmdir(lock).catch(() => console.error('Account lock cleanup failed'));
    }
    if (onChanged) {
      try { await onChanged(); } catch { console.error('Post-change callback failed after account update'); }
    }
    return json(res, 200, { ok: true, message: "密码已更新；Nginx 下一次请求即使用新密码。" });
  };
}

export function createAccountServer(options) {
  const handler = createAccountHandler(options);
  return http.createServer((req, res) => {
    handler(req, res).catch(error => {
      console.error(error);
      json(res, 500, { error: { code: "INTERNAL_ERROR", message: "服务未完成此次操作。" } });
    });
  });
}
