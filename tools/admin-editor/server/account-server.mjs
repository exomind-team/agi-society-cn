// Standalone online password-change service for the Nginx Basic Auth gate.
// It is not part of the content editor and has no content-store access.
// It only replaces the hash of the configured admin user; Nginx reloads the
// .htpasswd file on every request, so the change takes effect immediately.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  apr1, verifyPassword, parseHtpasswd, formatHtpasswd, checkPasswordPolicy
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
  onChanged = null,
  now = () => Date.now()
} = {}) {
  if (!htpasswdPath) throw new Error("htpasswdPath is required");
  const ingress = new Map();

  function rateLimited(ip) {
    const t = now();
    const bucket = ingress.get(ip) || [];
    const fresh = bucket.filter(time => t - time < 60000);
    fresh.push(t);
    ingress.set(ip, fresh);
    return fresh.length > MAX_INGRESS_PER_MINUTE;
  }

  async function readHash() {
    const text = await fs.readFile(htpasswdPath, "utf8");
    return parseHtpasswd(text).get(adminUser) || null;
  }

  return async function handle(req, res) {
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

    const currentHash = await readHash();
    if (!currentHash || !verifyPassword(credentials.password, currentHash)) {
      return json(res, 401, { error: { code: "BAD_CURRENT_PASSWORD", message: "当前密码不正确。" } });
    }

    const nextText = formatHtpasswd(new Map([[adminUser, apr1(body.newPassword)]]));
    // Write into the same directory and rename, so Nginx never reads a partial file.
    // (A single-file bind mount cannot be renamed over; the deployment mounts the directory.)
    const directory = path.dirname(htpasswdPath);
    const temporary = path.join(directory, `.htpasswd.tmp-${process.pid}-${Date.now()}`);
    await fs.writeFile(temporary, nextText, { mode: 0o644 });
    try {
      await fs.rename(temporary, htpasswdPath);
    } catch (error) {
      await fs.rm(temporary, { force: true });
      if (error.code === "EBUSY" || error.code === "EXDEV") {
        return json(res, 500, {
          error: {
            code: "ATOMIC_WRITE_UNAVAILABLE",
            message: "当前部署方式无法原子替换密码文件；请改为挂载目录后重试，未修改旧密码。"
          }
        });
      }
      throw error;
    }
    if (onChanged) await onChanged();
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
