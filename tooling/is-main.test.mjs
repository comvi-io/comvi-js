import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("a script started through a symlink runs (isMain), and one imported does not", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "comvi-is-main-"));
  try {
    const script = path.join(dir, "script.mjs");
    writeFileSync(
      script,
      `import { isMain } from ${JSON.stringify(path.join(ROOT, "tooling/is-main.mjs"))};\n` +
        `if (isMain(import.meta.url)) process.exit(7);\n`,
    );
    const link = path.join(dir, "link.mjs");
    symlinkSync(script, link);
    assert.equal(spawnSync(process.execPath, [script]).status, 7);
    assert.equal(spawnSync(process.execPath, [link]).status, 7);
    const importer = path.join(dir, "importer.mjs");
    writeFileSync(importer, `import ${JSON.stringify(script)};\n`);
    assert.equal(spawnSync(process.execPath, [importer]).status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("no script compares process.argv[1] with its own URL directly (a walk of the tracked files)", () => {
  const files = spawnSync("git", ["ls-files", "*.mjs", "*.js"], { cwd: ROOT, encoding: "utf8" })
    .stdout.split("\n")
    .filter(Boolean);
  const direct = files.filter((f) =>
    /process\.argv\[1\]\s*===\s*fileURLToPath\(import\.meta\.url\)/.test(
      readFileSync(path.join(ROOT, f), "utf8"),
    ),
  );
  assert.deepEqual(direct, []);
});
