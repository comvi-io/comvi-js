import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A package README is read on npmjs.com, where a relative path resolves against the package,
 * not this repository: `../../.github/assets/…` is a broken image there. Every image and link
 * target in a package README is absolute (or an in-page `#anchor`).
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readmes = fs
  .readdirSync(path.join(ROOT, "packages"))
  .map((name) => path.join("packages", name, "README.md"))
  .filter((file) => fs.existsSync(path.join(ROOT, file)));

test("finds the package READMEs", () => assert.ok(readmes.length >= 10));

for (const file of readmes)
  test(`${file}: no relative image or link target`, () => {
    // Prose and HTML only: code (fences and inline) holds the app's own paths.
    const text = fs
      .readFileSync(path.join(ROOT, file), "utf8")
      .replace(/```[\s\S]*?```/g, "")
      .replace(/`[^`\n]*`/g, "");
    const relative = [
      ...text.matchAll(/(?:src|srcset|href)="(?!https?:|#|mailto:)([^"]+)"/g),
      ...text.matchAll(/\]\((?!https?:|#|mailto:)([^)\s]+)\)/g),
    ].map((m) => m[1]);
    assert.deepEqual(relative, []);
  });
