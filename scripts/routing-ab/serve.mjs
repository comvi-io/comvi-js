// Serve a built Next.js app for the routing probes (`routing-ab/run.mjs`, `navbytes.mjs`) and
// say which build it is: the probes compare builds, so every log names its target.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

/** Every `.js` file under `dir`, sorted, hashed: the `@comvi/next` build an app installed. */
function hashTree(dir) {
  const hash = createHash("sha256");
  const walk = (d) => {
    for (const name of fs.readdirSync(d).sort()) {
      const file = path.join(d, name);
      if (fs.statSync(file).isDirectory()) walk(file);
      else if (name.endsWith(".js")) hash.update(fs.readFileSync(file));
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return hash.digest("hex").slice(0, 16);
}

/** The identity of a built app: its build id, Next.js version, bundler and `@comvi/next` build. */
export function identity(appDir) {
  const dir = path.resolve(appDir);
  const next = path.join(dir, ".next");
  if (!fs.existsSync(path.join(next, "BUILD_ID")))
    throw new Error(`${dir}: no build (.next/BUILD_ID)`);
  const pkg = (name) => {
    const file = path.join(dir, "node_modules", name, "package.json");
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).version : "-";
  };
  return {
    dir,
    buildId: fs.readFileSync(path.join(next, "BUILD_ID"), "utf8").trim(),
    next: pkg("next"),
    bundler: fs.existsSync(path.join(next, "turbopack")) ? "turbopack" : "webpack",
    comviNext: pkg("@comvi/next"),
    comviNextDist: hashTree(path.join(dir, "node_modules/@comvi/next/dist")),
  };
}

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

/**
 * `next start` on a free port, in its own process group; `stop()` ends that group only (the
 * server this call started, never a process found by name).
 */
export async function serve(appDir) {
  const dir = path.resolve(appDir);
  const port = await freePort();
  const bin = path.join(dir, "node_modules/next/dist/bin/next");
  const child = spawn(process.execPath, [bin, "start", "-p", String(port)], {
    cwd: dir,
    env: { ...process.env, NODE_ENV: "production" },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const stop = () =>
    new Promise((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve();
      const timer = setTimeout(() => {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {
          // already gone
        }
      }, 5_000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
  // `localhost`, as the probes were recorded: a browser keeps the `Secure` locale cookie there.
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`${dir}: next start exited\n${output}`);
    try {
      await fetch(base + "/", { redirect: "manual" });
      return { base, stop };
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  await stop();
  throw new Error(`${dir}: no answer on ${base}\n${output}`);
}
