import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  clientChunkProblems,
  digestProblems,
  evaluate,
  middlewareChunkProblems,
  pluginChunkProblems,
  preflight,
  readiness,
  smokeSlot,
  staticRoutes,
  stopGroup,
} from "./run.mjs";

const NEXT_LOG = [
  "   ▲ Next.js 16.4.3\n   - Local:         http://localhost:4102\n",
  " ✓ Ready in 85ms\n",
];
const NITRO_LOG = ["Listening on http://127.0.0.1:4104\n"];

test("readiness: a response while our server announced no listener on the port → not ready", () => {
  // Another process on the port answers; ours has printed nothing yet.
  const state = readiness({ exited: null, answered: true, log: [], port: 4102 });

  assert.deepEqual(state, { ready: false });
});

test("readiness: a response while our server announced a DIFFERENT port → not ready", () => {
  const state = readiness({ exited: null, answered: true, log: NEXT_LOG, port: 4999 });

  assert.deepEqual(state, { ready: false });
});

test("readiness: EADDRINUSE in the child's output → a collision error", () => {
  const log = ["Error: listen EADDRINUSE: address already in use :::4102\n"];

  const state = readiness({ exited: null, answered: true, log, port: 4102 });

  assert.equal(state.collision, true);
  assert.match(state.error, /port 4102 is already in use/);
});

test("readiness: the child exited → an error, even if something answered", () => {
  const state = readiness({
    exited: { code: 1, signal: null },
    answered: true,
    log: NEXT_LOG,
    port: 4102,
  });

  assert.match(state.error, /server exited/);
  assert.equal(state.collision, false);
});

for (const [kind, log, port] of [
  ["next start", NEXT_LOG, 4102],
  ["nitro", NITRO_LOG, 4104],
]) {
  test(`readiness: ${kind} answered and announced our port → ready`, () => {
    const state = readiness({ exited: null, answered: true, log, port });

    assert.deepEqual(state, { ready: true });
  });

  test(`readiness: ${kind} announced our port but nothing answered yet → not ready`, () => {
    const state = readiness({ exited: null, answered: false, log, port });

    assert.deepEqual(state, { ready: false });
  });
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === "ESRCH") return false;
    throw error;
  }
}

/** Spawns `script` as the leader of a new process group; resolves with it once it printed a line. */
function spawnGroup(script) {
  const child = spawn(process.execPath, ["-e", script], {
    detached: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.stdout.once("data", (chunk) => resolve({ child, line: String(chunk).trim() }));
  });
}

test(
  "stopGroup: the leader already exited, a forked worker lives on → the worker is stopped",
  { timeout: 10_000 },
  async () => {
    const { child, line } = await spawnGroup(
      "const w = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });" +
        "console.log(w.pid); setTimeout(() => process.exit(0), 50);",
    );
    const worker = Number(line);
    await new Promise((resolve) => child.once("exit", resolve));
    assert.equal(alive(worker), true);

    await stopGroup(child.pid, { graceMs: 2_000 });

    assert.equal(alive(worker), false);
  },
);

test(
  "stopGroup: a group that ignores SIGTERM → SIGKILL after the grace period, bounded",
  { timeout: 10_000 },
  async () => {
    const { child } = await spawnGroup(
      "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000); console.log('up');",
    );
    // Bounded: settling at all (within the test's timeout) is the proof; no duration is measured.
    const outcome = await stopGroup(child.pid, { graceMs: 300 });

    assert.equal(outcome, "killed");
    assert.equal(alive(child.pid), false);
  },
);

test("stopGroup: EPERM from the liveness probe means the group is still going (macOS), not an error", async () => {
  const probes = ["EPERM", "EPERM", "ESRCH"];
  const kill = (_pid, signal) => {
    if (signal !== 0) return;
    const code = probes.shift();
    throw Object.assign(new Error(`kill ${code}`), { code });
  };

  const outcome = await stopGroup(123456, { kill, graceMs: 1_000 });

  assert.equal(outcome, "terminated");
  assert.deepEqual(probes, []);
});

test("stopGroup: a group that is already gone → resolves (ESRCH is not an error)", async () => {
  const kill = () => {
    throw Object.assign(new Error("kill ESRCH"), { code: "ESRCH" });
  };

  const outcome = await stopGroup(123456, { kill });

  assert.equal(outcome, "gone");
});

test("stopGroup: any other kill error (EPERM) → rejects instead of being swallowed", async () => {
  const kill = () => {
    throw Object.assign(new Error("kill EPERM"), { code: "EPERM" });
  };

  await assert.rejects(stopGroup(123456, { kill }), { code: "EPERM" });
});

function standWith({ declared, installed, section = "devDependencies" }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smoke-preflight-"));
  fs.mkdirSync(path.join(dir, "node_modules", "next"), { recursive: true });
  fs.mkdirSync(path.join(dir, ".next"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".next", "BUILD_ID"), "x");
  fs.writeFileSync(
    path.join(dir, "node_modules", "next", "package.json"),
    JSON.stringify({ version: installed }),
  );
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ [section]: { next: declared } }),
  );
  return dir;
}
const NEXT_APP = { kind: "next", framework: "next", major: 15 };

test("preflight: a stand pinned to an exact version that is not the installed one → a problem naming both", () => {
  const dir = standWith({ declared: "15.5.29", installed: "15.5.30" });

  const problems = preflight("next", NEXT_APP, dir);

  assert.deepEqual(problems, ["test-apps/next pins next@15.5.29 but 15.5.30 is installed"]);
});

test("preflight: the same pin under dependencies → the same problem", () => {
  const dir = standWith({ declared: "15.5.29", installed: "15.5.30", section: "dependencies" });

  const problems = preflight("next", NEXT_APP, dir);

  assert.deepEqual(problems, ["test-apps/next pins next@15.5.29 but 15.5.30 is installed"]);
});

test("preflight: the committed test-apps/next manifest keeps its exact pin where preflight reads it", () => {
  const manifest = JSON.parse(
    fs.readFileSync(new URL("../../test-apps/next/package.json", import.meta.url), "utf8"),
  );
  const pinned = manifest.devDependencies?.next ?? manifest.dependencies?.next;
  const dir = standWith({ declared: pinned, installed: "15.5.999" });

  assert.match(pinned, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(preflight("next", NEXT_APP, dir), [
    `test-apps/next pins next@${pinned} but 15.5.999 is installed`,
  ]);
});

test("preflight: an exact pin that is installed, and a range, are not flagged", () => {
  assert.deepEqual(
    preflight("next", NEXT_APP, standWith({ declared: "15.5.29", installed: "15.5.29" })),
    [],
  );
  assert.deepEqual(
    preflight("next", NEXT_APP, standWith({ declared: "^15.5.28", installed: "15.5.30" })),
    [],
  );
});

function floorStandWith({ nuxt, nitropack }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smoke-floor-"));
  for (const [name, version] of [
    ["nuxt", nuxt],
    ["nitropack", nitropack],
  ]) {
    fs.mkdirSync(path.join(dir, "node_modules", name), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "node_modules", name, "package.json"),
      JSON.stringify({ version }),
    );
  }
  fs.mkdirSync(path.join(dir, ".output", "server"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".output", "server", "index.mjs"), "");
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ dependencies: { nuxt: "4.0.0" } }),
  );
  return dir;
}
const FLOOR_APP = {
  kind: "nuxt",
  framework: "nuxt",
  major: 4,
  node: 22,
  floor: { from: "nuxt4", pins: { nuxt: "4.0.0" }, overrides: { nitropack: "2.12.9" } },
};

test("preflight: a floor stand on its Node major with the exact Nuxt and override → no problem", () => {
  const dir = floorStandWith({ nuxt: "4.0.0", nitropack: "2.12.9" });

  assert.deepEqual(preflight("nuxt4-floor", FLOOR_APP, dir, "22.22.3"), []);
});

test("preflight: a floor stand run on another Node major → a problem naming both", () => {
  const dir = floorStandWith({ nuxt: "4.0.0", nitropack: "2.12.9" });

  assert.deepEqual(preflight("nuxt4-floor", FLOOR_APP, dir, "24.22.1"), [
    "the nuxt4-floor stand runs on Node 22, this is Node 24.22.1",
  ]);
});

test("preflight: a floor stand whose installed override differs from the one it names → a problem", () => {
  const dir = floorStandWith({ nuxt: "4.0.0", nitropack: "2.12.0" });

  assert.deepEqual(preflight("nuxt4-floor", FLOOR_APP, dir, "22.22.3"), [
    "the nuxt4-floor stand overrides nitropack@2.12.9 but 2.12.0 is installed",
  ]);
});

test("preflight: a floor stand whose Nuxt resolved past the exact pin → a problem", () => {
  const dir = floorStandWith({ nuxt: "4.0.3", nitropack: "2.12.9" });

  assert.deepEqual(preflight("nuxt4-floor", FLOOR_APP, dir, "22.22.3"), [
    "the nuxt4-floor stand pins nuxt@4.0.0 but 4.0.3 is installed",
  ]);
});

/** A `.next` with a middleware chunk and one server chunk, each holding `text`. */
function builtNext({ middleware, server, layout = "edge" }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comvi-smoke-next-"));
  fs.mkdirSync(path.join(dir, "server/src"), { recursive: true });
  fs.mkdirSync(path.join(dir, "server/chunks"), { recursive: true });
  if (layout === "edge") {
    fs.writeFileSync(
      path.join(dir, "server/middleware-manifest.json"),
      JSON.stringify({ middleware: { "/": { files: ["server/src/middleware.js"] } } }),
    );
    fs.writeFileSync(path.join(dir, "server/src/middleware.js"), middleware);
  } else {
    fs.writeFileSync(path.join(dir, "server/middleware-manifest.json"), '{"middleware":{}}');
    fs.writeFileSync(
      path.join(dir, "server/middleware.js"),
      'var R=require("./chunks/rt.js")("server/middleware.js")\nR.c("server/chunks/proxy.js")\n',
    );
    fs.writeFileSync(path.join(dir, "server/chunks/proxy.js"), middleware);
  }
  fs.writeFileSync(path.join(dir, "server/chunks/page.js"), server);
  return dir;
}

const SERVER =
  'throw Error(`two copies of @comvi/core: ${v}, 1`);p(r,"`headers()`");v(p,"unprefixed_shadow");';

for (const layout of ["edge", "node proxy"]) {
  test(`middleware chunk (${layout}): the server's core and next/headers are problems`, () => {
    const dir = builtNext({ middleware: SERVER, server: SERVER, layout });
    const problems = middlewareChunkProblems(dir);
    // The validator is checked in the Edge layout only: Next 16's Node proxy keeps it
    // (Next inlines NEXT_RUNTIME "nodejs" there; lot B-Next follow-up).
    assert.equal(problems.length, layout === "edge" ? 3 : 2);
    assert.match(problems[0], /core's instance code is in the middleware chunk/);
    assert.match(problems[1], /next\/headers is in the middleware chunk/);
    if (layout === "edge")
      assert.match(problems[2], /pathnames validator is in the middleware chunk/);
  });

  test(`middleware chunk (${layout}): routing alone passes`, () => {
    const dir = builtNext({ middleware: "export const r = 1;", server: SERVER, layout });
    assert.deepEqual(middlewareChunkProblems(dir), []);
  });
}

test("middleware chunk: a marker the server build does not have fails the control", () => {
  const dir = builtNext({ middleware: "export const r = 1;", server: "export const s = 1;" });
  const problems = middlewareChunkProblems(dir);
  assert.equal(problems.length, 3);
  for (const p of problems) assert.match(p, /^control: .* is nowhere in the server build/);
});

/** A Node middleware (`server/middleware.js`, Turbopack) whose chunks load each other. */
function builtNodeMiddleware({ stub, chunks, nft }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comvi-smoke-next-"));
  fs.mkdirSync(path.join(dir, "server/chunks"), { recursive: true });
  fs.writeFileSync(path.join(dir, "server/middleware-manifest.json"), '{"middleware":{}}');
  fs.writeFileSync(path.join(dir, "server/middleware.js"), stub);
  fs.writeFileSync(path.join(dir, "server/chunks/rt.js"), "module.exports = () => ({});");
  for (const [name, text] of Object.entries(chunks))
    fs.writeFileSync(path.join(dir, "server/chunks", name), text);
  if (nft)
    fs.writeFileSync(
      path.join(dir, "server/middleware.js.nft.json"),
      JSON.stringify({ files: nft }),
    );
  fs.writeFileSync(path.join(dir, "server/chunks/page.js"), SERVER);
  return dir;
}
const STUB = (...chunks) =>
  'var R=require("./chunks/rt.js")("server/middleware.js")\n' +
  chunks.map((c) => `R.c("server/chunks/${c}")\n`).join("");

test("middleware chunk: a contaminated chunk two hops from the entry is found (lot 0e)", () => {
  const dir = builtNodeMiddleware({
    stub: STUB("a.js"),
    chunks: { "a.js": 'R.c("server/chunks/b.js");export const r = 1;', "b.js": SERVER },
  });
  const problems = middlewareChunkProblems(dir);
  assert.equal(problems.length, 2, problems.join("\n"));
  assert.match(
    problems[0],
    /core's instance code is in the middleware chunk: server\/chunks\/b\.js/,
  );
});

test("middleware chunk: a contaminated chunk only the trace lists (middleware.js.nft.json) is found", () => {
  const dir = builtNodeMiddleware({
    stub: STUB("a.js"),
    chunks: { "a.js": "export const r = 1;", "c.js": SERVER },
    nft: ["chunks/a.js", "chunks/c.js", "chunks/rt.js", "../../node_modules/next/dist/x.js"],
  });
  const problems = middlewareChunkProblems(dir);
  assert.equal(problems.length, 2, problems.join("\n"));
  assert.match(problems[1], /next\/headers is in the middleware chunk: server\/chunks\/c\.js/);
});

test("middleware chunk: a stub that loads no chunk is an unrecognised layout, not a pass", () => {
  const dir = builtNodeMiddleware({
    stub: 'var R=require("./chunks/rt.js")("server/middleware.js")\nmodule.exports=R.m(1)\n',
    chunks: {},
  });
  assert.match(middlewareChunkProblems(dir).join("\n"), /unrecognised middleware layout/);
});

test("middleware chunk: a trace with the runtime only is no real chunk", () => {
  const dir = builtNodeMiddleware({
    stub: 'var R=require("./chunks/rt.js")("server/middleware.js")\n',
    chunks: {},
    nft: ["chunks/rt.js"],
  });
  assert.match(middlewareChunkProblems(dir).join("\n"), /unrecognised middleware layout/);
});

test("middleware chunk: no middleware file is a problem", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comvi-smoke-next-"));
  fs.mkdirSync(path.join(dir, "server"));
  assert.match(middlewareChunkProblems(dir)[0], /no middleware chunk/);
});

/** A built Next app with one browser chunk and one server chunk. */
function builtStatic({ browser, server }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comvi-smoke-static-"));
  fs.mkdirSync(path.join(dir, "static/chunks"), { recursive: true });
  fs.mkdirSync(path.join(dir, "server/chunks"), { recursive: true });
  fs.writeFileSync(path.join(dir, "static/chunks/a.js"), browser);
  fs.writeFileSync(path.join(dir, "server/chunks/b.js"), server);
  return dir;
}
const VALIDATOR = 'r(p,"unprefixed_shadow",w);r(p,"optional_shadow",l);';

test("browser bundle: the pathnames validator in .next/static is a problem", () => {
  const problems = clientChunkProblems(builtStatic({ browser: VALIDATOR, server: VALIDATOR }));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /pathnames validator is in the browser bundle: static\/chunks\/a\.js/);
});

test("browser bundle: without it, passes; a server build without it fails the control", () => {
  assert.deepEqual(clientChunkProblems(builtStatic({ browser: "x", server: VALIDATOR })), []);
  assert.match(clientChunkProblems(builtStatic({ browser: "x", server: "y" }))[0], /^control: /);
});

test("lot D2: a check with noSetCookie fails on any Set-Cookie of the response, and passes without one", () => {
  const check = { redirect: "/de/p/ueber-uns", noSetCookie: true };
  const response = { status: 307, location: "/de/p/ueber-uns", body: "" };
  assert.deepEqual(evaluate(check, { ...response, setCookie: [] }), []);
  assert.deepEqual(evaluate(check, { ...response, setCookie: ["comvi_locale=de; Path=/"] }), [
    "writes a cookie: comvi_locale=de; Path=/",
  ]);
});

test("evaluate: responseHeaders (lot D2) names a header that differs or is missing", () => {
  const headers = new Headers({ "x-comvi-factory": "app" });
  const base = { status: 200, location: null, body: "", setCookie: [], headers };
  assert.deepEqual(evaluate({ responseHeaders: { "x-comvi-factory": "layer" } }, base), [
    'header x-comvi-factory is "app", expected "layer"',
  ]);
  assert.deepEqual(evaluate({ responseHeaders: { "x-other": "1" } }, base), [
    'header x-other is null, expected "1"',
  ]);
  assert.deepEqual(evaluate({ responseHeaders: { "x-comvi-factory": "app" } }, base), []);
});

/** A built Next app with an Edge middleware chunk and one browser chunk, by their texts. */
function builtApp({ middleware, browser }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "d1-zero-"));
  fs.mkdirSync(path.join(dir, "server/edge"), { recursive: true });
  fs.mkdirSync(path.join(dir, "static/chunks"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "server/middleware-manifest.json"),
    JSON.stringify({ middleware: { "/": { files: ["server/edge/mw.js"] } } }),
  );
  fs.writeFileSync(path.join(dir, "server/edge/mw.js"), middleware);
  fs.writeFileSync(path.join(dir, "static/chunks/a.js"), browser);
  return dir;
}
const PLUGINS = 'x={name:"domains"};y={name:"alternateLinks"}';

test("lot D1 zero bytes: the main build without plugin code and the control with it pass", () => {
  assert.deepEqual(
    pluginChunkProblems(
      builtApp({ middleware: "m", browser: "b" }),
      builtApp({ middleware: PLUGINS, browser: "b" }),
    ),
    [],
  );
});

test("lot D1 zero bytes: plugin code in the main middleware, in the browser, or a control without it fails", () => {
  const control = builtApp({ middleware: PLUGINS, browser: "b" });
  const leaked = pluginChunkProblems(
    builtApp({ middleware: 'q={name: "domains"}', browser: "b" }),
    control,
  );
  assert.equal(leaked.length, 1);
  assert.match(leaked[0], /domains plugin is in an app that does not use it: server\/edge\/mw\.js/);
  const browser = pluginChunkProblems(
    builtApp({ middleware: "m", browser: "z={name:'alternateLinks'}" }),
    control,
  );
  assert.match(
    browser[0],
    /Link header plugin \(alternateLinks\) is in an app that does not use it: static\/chunks\/a\.js/,
  );
  const noControl = pluginChunkProblems(
    builtApp({ middleware: "m", browser: "b" }),
    builtApp({ middleware: "m", browser: PLUGINS }),
  );
  assert.ok(noControl.some((p) => /^control: the domains plugin is not in the middleware/.test(p)));
  assert.ok(noControl.some((p) => /reached the browser/.test(p)));
});

// Lot D1: the exact Location, the Link header, and every absolute URL's origin, parsed.
const headersOf = (link) => ({ get: (name) => (name === "link" ? link : null) });

test("evaluate: redirectTo compares the whole Location (an absolute one included)", () => {
  const check = { redirectTo: "https://c.localhost:1/fr/a" };
  assert.deepEqual(
    evaluate(check, { status: 307, location: "https://c.localhost:1/fr/a", body: "" }),
    [],
  );
  assert.equal(evaluate(check, { status: 307, location: "/fr/a", body: "" }).length, 1);
});

test("evaluate: link null forbids the header; a string is exact; linkHas each text", () => {
  const response = {
    status: 200,
    location: null,
    body: "",
    headers: headersOf('<https://a/x>; rel="alternate"'),
  };
  assert.equal(evaluate({ link: null }, response).length, 1);
  assert.deepEqual(evaluate({ link: '<https://a/x>; rel="alternate"' }, response), []);
  assert.equal(evaluate({ link: "other" }, response).length, 1);
  assert.deepEqual(evaluate({ linkHas: ["<https://a/x>"] }, response), []);
  assert.equal(evaluate({ linkHas: ["<https://b/x>"] }, response).length, 1);
  assert.deepEqual(
    evaluate({ link: null }, { status: 200, location: null, body: "", headers: headersOf(null) }),
    [],
  );
});

test("evaluate: origins parses the Location and every Link URL; another origin, or one in a path, fails", () => {
  const ok = ["https://a.localhost:1", "https://c.localhost:1"];
  const at = (location, link = null) => ({
    status: 307,
    location,
    body: "",
    headers: headersOf(link),
  });
  assert.deepEqual(evaluate({ origins: ok }, at("https://c.localhost:1/fr")), []);
  assert.deepEqual(evaluate({ origins: ok }, at("/fr")), []);
  assert.equal(evaluate({ origins: ok }, at("https://evil.test/fr")).length, 1);
  // `https://a.localhost:1@evil.test/` is evil.test's origin, whatever its text starts with
  assert.equal(evaluate({ origins: ok }, at("https://a.localhost:1@evil.test/")).length, 1);
  assert.equal(
    evaluate(
      { origins: ok },
      at(null, '<https://a.localhost:1/>; rel="alternate", <https://evil.test/>; rel="alternate"'),
    ).length,
    1,
  );
});

test("evaluate: origins resolves the Location against the request (a scheme-relative one is another origin)", () => {
  const ok = ["https://a.localhost:1"];
  const at = (location) => ({ status: 307, location, body: "", headers: headersOf(null) });
  assert.deepEqual(evaluate({ origins: ok }, at("/fr/a")), []);
  assert.equal(evaluate({ origins: ok }, at("//evil.test/x")).length, 1);
  // a backslash is a slash to a browser: `/\\evil.test` leaves the origin too
  assert.equal(evaluate({ origins: ok }, at("/\\evil.test/x")).length, 1);
});

test("evaluate: origins scans the body (canonical, hreflang, hrefs, the payload); a 200 must name one", () => {
  const ok = ["https://a.localhost:1"];
  const page = (body) => ({ status: 200, location: null, body, headers: headersOf(null) });
  assert.deepEqual(
    evaluate({ origins: ok }, page('<link rel="canonical" href="https://a.localhost:1/x">')),
    [],
  );
  assert.equal(evaluate({ origins: ok }, page('<a href="https://evil.test/x">')).length, 1);
  assert.equal(evaluate({ origins: ok }, page('<script>{"u":"//evil.test/y"}</script>')).length, 1);
  assert.equal(evaluate({ origins: ok }, page('<a href="/x">')).length, 1);
});

test("evaluate: linkHasNot fails on a text the Link header has", () => {
  const response = {
    status: 200,
    location: null,
    body: "",
    headers: headersOf('<https://a/x>; hreflang="es"'),
  };
  assert.equal(evaluate({ linkHasNot: ['hreflang="es"'] }, response).length, 1);
  assert.deepEqual(evaluate({ linkHasNot: ['hreflang="uk"'] }, response), []);
});

test("evaluate: origins reads no inline stylesheet (a license banner is no URL of the app)", () => {
  const ok = ["https://a.localhost:1"];
  const page = (body) => ({ status: 200, location: null, body, headers: headersOf(null) });
  assert.deepEqual(
    evaluate(
      { origins: ok },
      page(
        '<style>/*! x | https://tailwindcss.com */</style><link rel="canonical" href="https://a.localhost:1/">',
      ),
    ),
    [],
  );
});

test("smokeSlot: two worktrees get different fixed ports and floors directories; one worktree always the same", () => {
  const a = smokeSlot("/repo/.worktrees/rfix");
  const b = smokeSlot("/repo/.worktrees/rfixL");
  const main = smokeSlot("/repo");

  assert.deepEqual(smokeSlot("/repo/.worktrees/rfix"), a);
  for (const [x, y] of [
    [a, b],
    [a, main],
    [b, main],
  ]) {
    for (const key of ["mock", "domains", "d1"]) assert.notEqual(x[key], y[key], key);
    assert.notEqual(x.floors, y.floors);
  }
  // Within one worktree the three ports are distinct, none is a well-known one, and none is in
  // the range an OS assigns by itself (Linux from 32768).
  for (const s of [a, b, main]) {
    assert.equal(new Set([s.mock, s.domains, s.d1]).size, 3);
    for (const port of [s.mock, s.domains, s.d1]) assert.ok(port >= 20000 && port < 29000, port);
  }
});

test("preflight: a floor stand's other pin (React's floor) not installed exactly → a problem; installed → none", () => {
  const app = {
    ...FLOOR_APP,
    floor: { ...FLOOR_APP.floor, pins: { nuxt: "4.0.0", react: "19.0.0" } },
  };
  const dir = floorStandWith({ nuxt: "4.0.0", nitropack: "2.12.9" });
  const react = path.join(dir, "node_modules", "react");
  fs.mkdirSync(react, { recursive: true });
  fs.writeFileSync(path.join(react, "package.json"), JSON.stringify({ version: "19.3.1" }));
  assert.deepEqual(preflight("nuxt4-floor", app, dir, "22.22.3"), [
    "the nuxt4-floor stand pins react@19.0.0 but 19.3.1 is installed",
  ]);
  fs.writeFileSync(path.join(react, "package.json"), JSON.stringify({ version: "19.0.0" }));
  assert.deepEqual(preflight("nuxt4-floor", app, dir, "22.22.3"), []);
});

test("the react peer floor of @comvi/next is a floor stand on both Next majors, run on the current Node", async () => {
  const { floorStands } = await import("./run.mjs");
  const next = JSON.parse(
    fs.readFileSync(new URL("../../packages/next/package.json", import.meta.url), "utf8"),
  );
  const floor = next.peerDependencies.react.replace(/^\^/, "");
  assert.ok(floorStands().current.includes("next-react-floor"));
  assert.ok(floorStands().current.includes("next16-react-floor"));
  assert.equal(floor, "19.0.0");
});

test("the parity record names the Nuxt 3 version the floor stands really pin", () => {
  const here = path.dirname(new URL(import.meta.url).pathname);
  const run = fs.readFileSync(path.join(here, "run.mjs"), "utf8");
  // The lowest Nuxt 3 any stand pins is the floor.
  const floor = [...run.matchAll(/\bnuxt: "3\.([0-9]+)\.([0-9]+)"/g)]
    .map((m) => [Number(m[1]), Number(m[2])])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
  assert.ok(floor, "a Nuxt 3 floor pin");
  const doc = fs.readFileSync(path.join(here, "../../docs/design/next-nuxt-parity.md"), "utf8");
  const said = /the floor stands now run\s+(3\.[0-9.]+[0-9])/.exec(doc);
  assert.ok(said, "the parity record states the floor stands' Nuxt 3 version");
  assert.equal(said[1], `3.${floor[0]}.${floor[1]}`);
});

test("every advertised Nuxt floor stand pins the peer floor of its major", async () => {
  const { nuxtFloorPins } = await import("./run.mjs");
  const peer = JSON.parse(
    fs.readFileSync(new URL("../../packages/nuxt/package.json", import.meta.url), "utf8"),
  ).peerDependencies.nuxt;
  // `^3.12.3 || ^4.0.0`: the floor of each major
  const floors = Object.fromEntries(
    [...peer.matchAll(/\^(\d+)\.(\d+)\.(\d+)/g)].map((m) => [Number(m[1]), m.slice(1).join(".")]),
  );
  const stands = nuxtFloorPins();
  assert.ok(stands.length >= 6, `the floor stands: ${stands.map((s) => s.name).join(", ")}`);
  for (const stand of stands) assert.equal(stand.nuxt, floors[stand.major], stand.name);
});

test("the Nuxt versions excused Nuxt's own 404 hydration message are within the peer range", () => {
  const here = path.dirname(new URL(import.meta.url).pathname);
  const spec = fs.readFileSync(path.join(here, "nuxt.spec.ts"), "utf8");
  const list = /const NUXT_404_HYDRATION_MESSAGE = \[([^\]]*)\]/.exec(spec);
  assert.ok(list, "the list in nuxt.spec.ts");
  const versions = [...list[1].matchAll(/"([0-9.]+)"/g)].map((m) => m[1].split(".").map(Number));
  assert.ok(versions.length > 0);
  const below = (v, floor) =>
    v[0] === floor[0] && (v[1] < floor[1] || (v[1] === floor[1] && v[2] < floor[2]));
  for (const v of versions) {
    assert.ok([3, 4].includes(v[0]), v.join("."));
    assert.ok(
      !below(v, [3, 12, 3]) && !below(v, [4, 0, 0]),
      `${v.join(".")} is below the peer floor`,
    );
  }
});

test("evaluate: same names an element whose markup differs from the first one's, or a missing first", () => {
  const body = (a, b) =>
    `<html><body><p data-testid="s">${a}</p><p data-testid="c">${b}</p></body></html>`;
  const base = { status: 200, location: null, setCookie: [] };
  assert.deepEqual(
    evaluate({ same: ["s", "c"] }, { ...base, body: body("Hi <b>x</b>", "Hi <b>x</b>") }),
    [],
  );
  assert.deepEqual(evaluate({ same: ["s", "c"] }, { ...base, body: body("Hi", "Hey") }), [
    'c is "Hey", s "Hi"',
  ]);
  assert.deepEqual(evaluate({ same: ["none", "c"] }, { ...base, body: body("Hi", "Hi") }), [
    "no element none",
    'c is "Hi", none null',
  ]);
});

test("digestProblems: an error the browser saw must be in the server's log under its digest", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "digest-"));
  const file = path.join(dir, "server-errors.json");
  fs.writeFileSync(file, JSON.stringify([{ digest: "42", message: "none has run" }]));
  const block = (m, d) =>
    ` ⨯ Error: [@comvi/next] ${m}\n    at x (page.tsx:1:1) {\n  digest: '${d}'\n}\n`;
  assert.deepEqual(digestProblems(block("none has run", "42"), file), []);
  // the message under another error's digest, and the digest under another message: no
  assert.deepEqual(digestProblems(block("none has run", "7") + block("other", "42"), file), [
    `the server's log has no error "none has run" with digest 42`,
  ]);
  assert.deepEqual(digestProblems("", path.join(dir, "absent.json")), [
    "no absent.json: the scenario that writes it did not run",
  ]);
});

test("staticRoutes: only the routes Next prerendered whole (○), not the partial ones (◐)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "static-routes-"));
  try {
    assert.equal(staticRoutes(dir), null);
    const route = (compute, response) => ({ renderingMode: "PARTIALLY_STATIC", compute, response });
    fs.writeFileSync(
      path.join(dir, "prerender-manifest.json"),
      JSON.stringify({
        routes: {
          "/uk": route("static", "complete"),
          "/en": route("static", "complete"),
          "/uk/cookie": route("resuming", "initial"),
          "/uk/half": route("static", "initial"),
          "/_not-found": route("blocking", "empty"),
          "/uk/blocking": route("blocking", "complete"),
        },
      }),
    );
    assert.deepEqual(staticRoutes(dir), ["/en", "/uk"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
