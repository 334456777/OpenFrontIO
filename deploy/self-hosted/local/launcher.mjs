// Plays the self-hosted build on this machine, without nginx.
//
//   node launcher.mjs <releaseDir> [port] [--open]
//
// Starts the game servers from <releaseDir> (master on :3000, workers on
// :3001.., settings from ../../server.env next to the releases folder) and
// serves http://localhost:<port>/openfrontio/ with the same routing as
// pi/nginx-games.yusteven.com.conf on the Pi. Closing the window (or Ctrl+C)
// stops everything. Installed into local-play/ by local-install.sh.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";

const args = process.argv.slice(2);
const open = args.includes("--open");
const [relArg, portArg] = args.filter((a) => !a.startsWith("--"));
const releaseDir = path.resolve(relArg ?? "app");
const port = Number(portArg ?? 9100);
const BASE = "/openfrontio";
const MASTER = 3000;
const home = path.resolve(releaseDir, "..", "..");

function readEnvFile(file) {
  const out = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const env = {
  ...process.env,
  ...readEnvFile(path.join(home, "server.env")),
  GIT_COMMIT: fs.readFileSync(path.join(releaseDir, "COMMIT"), "utf8").trim(),
};
const numWorkers = Number(env.NUM_WORKERS ?? 2);

function portInUse(p) {
  return new Promise((resolve) => {
    const s = net.connect(p, "127.0.0.1");
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("error", () => resolve(false));
  });
}

for (const p of [
  MASTER,
  ...Array.from({ length: numWorkers }, (_, i) => MASTER + 1 + i),
  port,
]) {
  if (await portInUse(p)) {
    console.error(
      `端口 ${p} 已被占用（开发服务器或另一个本地版还开着？），先关掉它再启动。`,
    );
    process.exit(1);
  }
}

// --- game servers ----------------------------------------------------------
fs.mkdirSync(path.join(home, "logs"), { recursive: true });
const log = fs.openSync(path.join(home, "logs", "server.log"), "a");
const server = spawn(
  process.execPath,
  [
    path.join(releaseDir, "node_modules", "tsx", "dist", "cli.mjs"),
    "src/server/Server.ts",
  ],
  { cwd: releaseDir, env, stdio: ["ignore", log, log] },
);
let stopping = false;
server.on("exit", (code) => {
  if (stopping) return;
  console.error(`游戏服务器退出了（代码 ${code}），详见 logs\\server.log`);
  process.exit(1);
});
function stop() {
  if (stopping) return;
  stopping = true;
  // The master forks the workers; on Windows killing it would orphan them.
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/T", "/F", "/PID", String(server.pid)], {
      stdio: "ignore",
    });
  } else {
    server.kill("SIGTERM");
  }
}
process.on("exit", stop);
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) {
  process.on(sig, () => process.exit(0));
}

// --- routing (mirrors the nginx site) --------------------------------------
function route(url) {
  if (url === BASE) return { redirect: `${BASE}/` };
  if (!url.startsWith(`${BASE}/`)) return { redirect: `${BASE}${url}` };
  const rest = url.slice(BASE.length);
  const pathname = rest.split("?")[0];
  if (/^\/(w\d+\/)?api\/adminbot\//.test(pathname)) return { status: 404 };
  if (pathname === "/api/create_game") {
    return {
      port: MASTER + 1 + Math.floor(Math.random() * numWorkers),
      path: rest,
    };
  }
  if (/^\/w\d+\/(game|player)\//.test(pathname))
    return { port: MASTER, path: rest };
  const w = /^\/w(\d+)(\/|$)/.exec(pathname);
  if (w) return { port: MASTER + 1 + Number(w[1]), path: rest };
  return { port: MASTER, path: rest };
}

function forwardedHeaders(req) {
  const ip = req.socket.remoteAddress ?? "";
  return {
    ...req.headers,
    "x-forwarded-for": req.headers["x-forwarded-for"]
      ? `${req.headers["x-forwarded-for"]}, ${ip}`
      : ip,
    "x-forwarded-proto": "http",
    "x-real-ip": ip,
  };
}

const proxy = http.createServer((req, res) => {
  const r = route(req.url ?? "/");
  if (r.redirect) {
    res.writeHead(302, { Location: r.redirect }).end();
    return;
  }
  if (r.status) {
    res.writeHead(r.status).end();
    return;
  }
  const up = http.request(
    {
      host: "127.0.0.1",
      port: r.port,
      path: r.path,
      method: req.method,
      headers: forwardedHeaders(req),
    },
    (upRes) => {
      res.writeHead(upRes.statusCode ?? 502, upRes.rawHeaders);
      upRes.pipe(res);
    },
  );
  up.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(up);
});

proxy.on("upgrade", (req, socket, head) => {
  const r = route(req.url ?? "/");
  if (!r.port) {
    socket.destroy();
    return;
  }
  const up = net.connect(r.port, "127.0.0.1", () => {
    let raw = `${req.method} ${r.path} HTTP/1.1\r\n`;
    for (const [k, v] of Object.entries(forwardedHeaders(req))) {
      for (const val of Array.isArray(v) ? v : [v]) raw += `${k}: ${val}\r\n`;
    }
    up.write(`${raw}\r\n`);
    if (head.length) up.write(head);
    socket.pipe(up).pipe(socket);
  });
  up.on("error", () => socket.destroy());
  socket.on("error", () => up.destroy());
});

proxy.listen(port, "127.0.0.1");

// --- wait until the master answers, then say where to go --------------------
const url = `http://localhost:${port}${BASE}/`;
for (let i = 0; i < 60; i++) {
  const ok = await new Promise((resolve) => {
    http
      .get({ host: "127.0.0.1", port: MASTER, path: "/api/health" }, (r) => {
        r.resume();
        resolve(r.statusCode === 200);
      })
      .on("error", () => resolve(false));
  });
  if (ok) break;
  await new Promise((r) => setTimeout(r, 1000));
}
console.log(`本地版已启动：${url}`);
console.log("关掉这个窗口（或按 Ctrl+C）就会停止。日志在 logs\\server.log。");
if (open) {
  if (process.platform === "win32")
    spawn("cmd", ["/c", "start", "", url], { stdio: "ignore", detached: true });
  else spawn("xdg-open", [url], { stdio: "ignore", detached: true });
}
