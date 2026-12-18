import http from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHmac, timingSafeEqual } from "node:crypto";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "dist");
const port = Number(process.env.PORT || 10000);
const password = process.env.PROXY_PASSWORD;
if (!password || password.length < 16) throw new Error("Set PROXY_PASSWORD to a unique password of at least 16 characters.");
const cookieName = "browserjs_session";
const sessionValue = createHmac("sha256", password).update("browser.js-session-v1").digest("hex");
function hasSession(req) {
  const item = (req.headers.cookie || "").split(";").map(v => v.trim()).find(v => v.startsWith(cookieName + "="));
  if (!item) return false;
  const a = Buffer.from(item.slice(cookieName.length + 1));
  const b = Buffer.from(sessionValue);
  return a.length === b.length && timingSafeEqual(a, b);
}
function loginPage(error = false) {
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Browser.js sign in</title><style>body{font:16px system-ui;max-width:380px;margin:15vh auto;padding:24px;background:#111;color:#eee}input,button{box-sizing:border-box;width:100%;padding:12px;margin-top:12px;border-radius:8px;border:1px solid #555;background:#222;color:#fff}button{background:#5672d8;border:0;cursor:pointer}.error{color:#ff8c8c}</style><h1>Browser.js</h1><p>Enter your private access password to continue.</p>' + (error ? '<p class="error">Incorrect password. Try again.</p>' : '') + '<form method="post" action="/login"><input type="password" name="password" autocomplete="current-password" placeholder="Access password" required autofocus><button type="submit">Sign in</button></form></html>';
}
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

wisp.options.allow_private_ips = false;
wisp.options.allow_loopback_ips = false;
wisp.options.allow_direct_ip = false;
wisp.options.port_whitelist = [80, 443];
wisp.options.stream_limit_total = 64;
wisp.options.stream_limit_per_host = 8;
wisp.options.allow_udp_streams = false;

const server = http.createServer(async (req, res) => {
  if (req.url === "/healthz") {
    res.writeHead(200, { "content-type": "text/plain" }).end("ok");
    return;
  }
  if (req.url === "/login" && req.method === "GET") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(loginPage());
    return;
  }
  if (req.url === "/login" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4096) { res.writeHead(413).end("Request too large"); return; }
    }
    const submitted = new URLSearchParams(body).get("password") || "";
    const a = Buffer.from(submitted);
    const b = Buffer.from(password);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      res.writeHead(401, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(loginPage(true));
      return;
    }
    res.writeHead(303, {
      "set-cookie": cookieName + "=" + sessionValue + "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000",
      "location": "/",
      "cache-control": "no-store",
    }).end();
    return;
  }
  if (req.url === "/logout") {
    res.writeHead(303, { "set-cookie": cookieName + "=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0", "location": "/login" }).end();
    return;
  }
  if (!hasSession(req)) {
    res.writeHead(303, { "location": "/login", "cache-control": "no-store" }).end();
    return;
  }
  try {
    const pathname = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname);
    let file = path.resolve(root, "." + pathname);
    if (!file.startsWith(root + path.sep) && file !== path.join(root, "index.html")) {
      res.writeHead(403).end("Forbidden");
      return;
    }
    let info;
    try { info = await stat(file); } catch {}
    if (info?.isDirectory()) file = path.join(file, "index.html");
    try { info = await stat(file); } catch {}
    if (!info?.isFile()) {
      file = path.join(root, "index.html");
      info = await stat(file);
    }
    res.writeHead(200, {
      "content-type": mime[path.extname(file).toLowerCase()] || "application/octet-stream",
      "content-length": info.size,
      "x-content-type-options": "nosniff",
      "cache-control": path.basename(file) === "index.html" ? "no-cache" : "public, max-age=3600",
    });
    if (req.method === "HEAD") res.end();
    else createReadStream(file).pipe(res);
  } catch {
    res.writeHead(400).end("Bad request");
  }
});

server.on("upgrade", (req, socket, head) => {
  if (!hasSession(req)) { socket.write("HTTP/1.1 401 Unauthorized\\r\\nConnection: close\\r\\n\\r\\n"); socket.destroy(); return; }
  let requestOrigin;
  try { requestOrigin = new URL(req.headers.origin || "").host; } catch { socket.destroy(); return; }
  if (!req.headers.host || requestOrigin !== req.headers.host) { socket.destroy(); return; }
  let pathname;
  try { pathname = new URL(req.url || "/", "http://localhost").pathname; } catch {}
  if (pathname !== "/wisp/") {
    socket.destroy();
    return;
  }
  // Wisp remains on the same host as the app so HTTPS deployments use WSS.
  wisp.routeRequest(req, socket, head);
});

server.listen(port, "0.0.0.0", () => {
  console.log(`browser.js listening on ${port}`);
});
