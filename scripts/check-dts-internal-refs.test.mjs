import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { create } from "tar";

import { isDeclarationFile, scanTarball } from "./check-dts-internal-refs.mjs";

// A real `.tgz` laid out as `npm pack` writes it: every entry under `package/`.
async function fixtureTarball(files) {
  const dir = mkdtempSync(path.join(tmpdir(), "comvi-dts-refs-test-"));
  const pkg = path.join(dir, "package");
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(pkg, file)), { recursive: true });
    writeFileSync(path.join(pkg, file), text);
  }
  const tgz = path.join(dir, "fixture.tgz");
  await create({ gzip: true, file: tgz, cwd: dir }, ["package"]);
  return { tgz, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test("isDeclarationFile: .d.ts, .d.mts and .d.cts only", () => {
  assert.ok(isDeclarationFile("dist/index.d.ts"));
  assert.ok(isDeclarationFile("dist/index.d.mts"));
  assert.ok(isDeclarationFile("dist/index.d.cts"));
  assert.ok(isDeclarationFile("dist/T.svelte.d.ts"));
  assert.ok(!isDeclarationFile("dist/index.js"));
  assert.ok(!isDeclarationFile("dist/index.d.ts.map"));
  assert.ok(!isDeclarationFile("README.md"));
});

test("scanTarball: a declaration that cites the process fails with file:line and text", async () => {
  const { tgz, cleanup } = await fixtureTarball({
    "package.json": "{}",
    "dist/index.d.ts": "export {};\n/** Rejects early (review A). */\n",
    "dist/sub/a.d.mts": "// COM-123 and R3-18\nexport declare const a: 1;\n",
  });
  try {
    const matches = await scanTarball(tgz);
    assert.deepEqual(
      matches.map(({ file, line, text }) => ({ file, line, text })),
      [
        { file: "dist/index.d.ts", line: 2, text: "review A" },
        { file: "dist/sub/a.d.mts", line: 1, text: "COM-123" },
        { file: "dist/sub/a.d.mts", line: 1, text: "R3-18" },
      ],
    );
  } finally {
    cleanup();
  }
});

test("scanTarball: every alternative of the pattern is caught", async () => {
  const samples = [
    "R12-3",
    "lot 4",
    "review B",
    "owner decision",
    "owner brief",
    "Codex",
    "COM-7",
    "MEDIUM 2",
    "(H3)",
    "design §4",
    "design\n * §1.5",
    "synthesis §4.2",
    "owner 30.10",
    "merges the layers (the\n * 5.10)",
  ];
  const { tgz, cleanup } = await fixtureTarball({
    "dist/index.d.ts": samples.map((s) => `// ${s}`).join("\n"),
  });
  try {
    assert.equal((await scanTarball(tgz)).length, samples.length);
  } finally {
    cleanup();
  }
});

test("scanTarball: every process reference the release review found is caught, in a declaration and in the README", async () => {
  // One per file, so a sample that matches nothing shows by its file name.
  const samples = [
    "(routing contract 5.4)",
    "(B1r2 item 2)",
    "B1r item 17",
    "Lot 6a: the provider",
    "owner, 30.11.2026",
    "plan rev 14",
    "design note D.7",
    "a page switched off (5.3)",
    "it arrives in a later 0.8 release",
    "Workspace-private: nothing names it",
    "review N7",
    "lot K1 D2",
    "the brief §2",
    "fix round 3",
    "contract §5.4",
    "decision 7.24",
    "(plan 8.48)",
    "since round 2",
    "Check `routing.domains` (5.4 with the critic's revision 10)",
    "(review R2b S3: the middleware rewrote `/`)",
    "check time (measured, S2)",
    "a misspelt attribute (DX review item 14)",
    "the name is the owner's: these follow it",
    "the plan, rev 14",
    "a page switched off, N7)",
    "the prefix (M1: no slash)",
    "a page outside i18n has none, 5.3)",
    "merges the layers (the 5.10)",
    "5.3 for a page switched off",
    "// 5.4: with domains the URL goes",
    "the second review 7",
    "the locales that share one table (B.1 `U`)",
    "in its one order (D.5):",
    "// S2: an unprefixed URL",
    "Stages 0–6 of the design on a prefix-less path",
    "`U` of the routing contract, the core's own list",
    "the plan says the cookie stays",
    "deserialized again: probe F.1 #7",
    "readable: probe #4 saw it",
    "a plain `{x}` is always text (04.11.2026);",
    "the first review found it",
    "the second review asked for it",
    "the third review said so",
    "per the orchestrator",
    "the executor's report",
    "see REV3 S1",
    "FIX-r3 item 9",
    "as the second pass found",
    "kept, as the owner decided",
    "per decision 14",
  ];
  const files = Object.fromEntries(samples.map((s, i) => [`dist/s${i}.d.ts`, `/** ${s} */\n`]));
  const { tgz, cleanup } = await fixtureTarball({
    ...files,
    "README.md": samples.join("\n\n"),
  });
  try {
    const matches = await scanTarball(tgz);
    const missed = samples.filter((_, i) => !matches.some((m) => m.file === `dist/s${i}.d.ts`));
    assert.deepEqual(missed, []);
    const readme = new Set(matches.filter((m) => m.file === "README.md").map((m) => m.line));
    assert.deepEqual(
      samples.map((_, i) => i * 2 + 1).filter((line) => !readme.has(line)),
      [],
      "README lines without a match",
    );
  } finally {
    cleanup();
  }
});

test("scanTarball: user-facing text a README and a declaration need is not a process reference", async () => {
  const text = [
    "Peers: next ^15.5.29 || ^16.4.5, react ^19.3.1; Node 22.20.0 (or newer).",
    "`@comvi/core` 0.8.0 and Nuxt's server framework H3; a percent-encoding %C3%A9.",
    "Returns the key (default: `missing`), 5 B smaller, RFC 5646 tags such as en-US.",
    "The owner of the instance; items 1 to 3 of the list; a round trip.",
    "Opens in Next 16 (Turbopack) and Next 15.5 (webpack); TypeScript (5.6 or newer).",
    "`nuxt generate` (checked on Nuxt 3.21 and 4.6): pages outside i18n",
    "`localePrefix` per domain is `later` (0.8 rejects it).",
    "On Nuxt 3.10: the module reads page meta.",
    "Vue 3.5: `useId` is stable.",
    "Checked with (TypeScript 5.9, 6.0) in strict mode.",
    "It runs in the reactive owner's scope (Solid's `createRoot`).",
    "Matches the design system of the app; resolves in a Promise executor.",
  ].join("\n");
  const { tgz, cleanup } = await fixtureTarball({
    "README.md": text,
    "dist/index.d.ts": `/** ${text} */`,
  });
  try {
    assert.deepEqual(
      (await scanTarball(tgz)).map((m) => `${m.file}:${m.line} ${m.text}`),
      [],
    );
  } finally {
    cleanup();
  }
});

test("scanTarball: a clean tarball passes; a match in JS, a map or the manifest is ignored", async () => {
  const { tgz, cleanup } = await fixtureTarball({
    "package.json": '{"description": "see COM-1"}',
    "README.md": "Translates a key.",
    "dist/index.js": "// R3-18 COM-12 Codex\nexport const a = 1;\n",
    "dist/index.d.ts.map": '{"sources":["lot 1"]}',
    "dist/index.d.ts": "/** Translates a key. Returns the key when it is missing. */\nexport {};\n",
  });
  try {
    assert.deepEqual(await scanTarball(tgz), []);
  } finally {
    cleanup();
  }
});

test("scanTarball: a tarball without any declaration file is an error, not a pass", async () => {
  const { tgz, cleanup } = await fixtureTarball({ "dist/index.js": "export {};\n" });
  try {
    await assert.rejects(scanTarball(tgz), /no declaration file/);
  } finally {
    cleanup();
  }
});

test("scanTarball: a package without types may ship no declaration file", async () => {
  const { tgz, cleanup } = await fixtureTarball({ "dist/standalone.iife.js": "// COM-1\n" });
  try {
    assert.deepEqual(await scanTarball(tgz, { requireDeclarations: false }), []);
  } finally {
    cleanup();
  }
});
