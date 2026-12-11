#!/usr/bin/env node
/**
 * `pnpm check:next-readme-setup` (review R2c B2, R5 F-NEXT): EXECUTES the "Quick start" section of
 * `packages/next/README.md`. It writes the `create-next-app@16` scaffold files the Setup touches
 * (`cacheComponents: true`, the root layout and page, a `favicon.ico`, a file in `public/`),
 * runs the section's `rm` lines, writes every titled fence over it, then `next build` and
 * `next start`, and requests: `/` (the default locale's page), `/uk` (the other locale's),
 * `/favicon.ico` and `/next.svg` (files the proxy's matcher must leave alone). Fails closed.
 *
 * The app is built in `test-apps/next16/.readme-setup` (git-ignored), so it resolves Next 16,
 * React and `@comvi/next` from that stand's dependencies: what `npm install` gives a reader.
 *
 *   node scripts/next-readme-setup/run.mjs [--keep]
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCAFFOLD, planSetup } from "./plan.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const STAND = path.join(ROOT, "test-apps/next16");
const APP = path.join(STAND, ".readme-setup");
const NEXT = path.join(STAND, "node_modules/next/dist/bin/next");
const PORT = 45971;
const ENV = { ...process.env, NEXT_TELEMETRY_DISABLED: "1", CI: "1" };

/** A 1×1 icon: what the scaffold's `src/app/favicon.ico` is to the matcher (a file). */
function icon() {
  const b = Buffer.alloc(6 + 16 + 40 + 4 + 4);
  b.writeUInt16LE(1, 2);
  b.writeUInt16LE(1, 4);
  b.writeUInt8(1, 6);
  b.writeUInt8(1, 7);
  b.writeUInt16LE(1, 10);
  b.writeUInt16LE(32, 12);
  b.writeUInt32LE(48, 14);
  b.writeUInt32LE(22, 18);
  b.writeUInt32LE(40, 22);
  b.writeInt32LE(1, 26);
  b.writeInt32LE(2, 30);
  b.writeUInt16LE(1, 34);
  b.writeUInt16LE(32, 36);
  return b;
}

function write(rel, content) {
  const file = path.join(APP, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function get(p) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      { host: "127.0.0.1", port: PORT, path: p, headers: { "accept-language": "en" } },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (body += c));
        res.on("end", () =>
          resolve({ status: res.statusCode, body, location: res.headers.location }),
        );
      },
    );
    req.on("error", reject);
  });
}

async function waitUp(child) {
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null) throw new Error(`next start exited with ${child.exitCode}`);
    try {
      await get("/favicon.ico");
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error("next start did not come up");
}

async function main() {
  const plan = planSetup(fs.readFileSync(path.join(ROOT, "packages/next/README.md"), "utf8"));
  fs.rmSync(APP, { recursive: true, force: true });
  for (const [rel, content] of Object.entries(SCAFFOLD)) write(rel, content);
  write("src/app/favicon.ico", icon());
  for (const rel of plan.removes) fs.rmSync(path.join(APP, rel));
  for (const [rel, content] of Object.entries(plan.files)) write(rel, content);

  const build = spawnSync(process.execPath, [NEXT, "build"], {
    cwd: APP,
    env: ENV,
    encoding: "utf8",
  });
  if (build.status !== 0) {
    process.stdout.write(build.stdout + build.stderr);
    throw new Error("next build failed on the README's Setup");
  }
  const server = spawn(process.execPath, [NEXT, "start", "-p", String(PORT)], {
    cwd: APP,
    env: ENV,
    stdio: "ignore",
  });
  const failures = [];
  try {
    await waitUp(server);
    const expect = [
      ["/", 200, /<html lang="en"[^>]*>.*<h1>Hello, Alice!<\/h1>/s],
      ["/uk", 200, /<html lang="uk"[^>]*>.*<h1>Привіт, Alice!<\/h1>/s],
      ["/favicon.ico", 200, null],
      ["/next.svg", 200, null],
    ];
    for (const [p, status, body] of expect) {
      const r = await get(p);
      if (r.status !== status)
        failures.push(
          `${p}: ${r.status}${r.location ? ` → ${r.location}` : ""}, expected ${status}`,
        );
      else if (body && !body.test(r.body)) failures.push(`${p}: body does not match ${body}`);
    }
  } finally {
    server.kill();
  }
  if (!process.argv.includes("--keep")) fs.rmSync(APP, { recursive: true, force: true });
  if (failures.length) throw new Error(`README Setup app:\n  ${failures.join("\n  ")}`);
  console.log(
    "next-readme-setup: the README's Setup builds and serves on Next 16 (cacheComponents)",
  );
}

main().catch((error) => {
  console.error(`next-readme-setup: ${error.message}`);
  process.exit(1);
});
