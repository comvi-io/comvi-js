#!/usr/bin/env node
/**
 * No public page says what a later release keeps.
 *
 *   pnpm check:public-wording [--root <repo>]
 *
 * Pages: every tracked `README.md`, `MIGRATION.md`, every `.changeset/*.md` (they become the
 * changelog) and the newest file of `.github/release-notes/` (older notes are published history).
 *
 * A page fails when it contains one of `PHRASES`, in any case, across a line break and through
 * Markdown emphasis between its words (`kept **compatible**`): each is
 * the wording of a statement about a future version. Say what is public and what is internal
 * today instead.
 *
 * Exit 1 on any finding, 2 on a usage error.
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export const PHRASES = ["compatibility promise", "kept compatible", "a minor release"];

// Between two words: white space (a line break included), with Markdown emphasis markers
// (`*`, `_`, `~`) on either side of it: "kept **compatible**" is the phrase too.
const PATTERN = new RegExp(
  PHRASES.map((phrase) => phrase.replace(/ /g, "[*_~]*\\s+[*_~]*")).join("|"),
  "gi",
);

/**
 * `{ line, phrase }` for every banned phrase in a text; a phrase may wrap over a line break
 * and carry emphasis markers between its words.
 */
export function findPhrases(text) {
  return [...text.matchAll(PATTERN)].map((match) => ({
    line: text.slice(0, match.index).split("\n").length,
    phrase: match[0]
      .replace(/[*_~]+/g, "")
      .replace(/\s+/g, " ")
      .toLowerCase(),
  }));
}

const versionOf = (file) => path.basename(file, ".md").split(".").map(Number);

/** Repo-relative paths of the pages, sorted. */
export function publicPages(root) {
  const tracked = execFileSync("git", ["-C", root, "ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
  const notes = tracked
    .filter((file) => /^\.github\/release-notes\/\d+\.\d+\.\d+\.md$/.test(file))
    .sort((a, b) => {
      const [x, y] = [versionOf(a), versionOf(b)];
      return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
    });
  return tracked
    .filter(
      (file) =>
        path.basename(file) === "README.md" ||
        file === "MIGRATION.md" ||
        /^\.changeset\/[^/]+\.md$/.test(file),
    )
    .concat(notes.slice(-1))
    .sort();
}

/** `{ file, line, phrase }` for every banned phrase in the pages of `root`. */
export function checkPages(root) {
  const findings = [];
  const files = publicPages(root);
  for (const file of files) {
    for (const hit of findPhrases(fs.readFileSync(path.join(root, file), "utf8"))) {
      findings.push({ file, ...hit });
    }
  }
  return { files, findings };
}

export function parseArgs(argv) {
  const options = { root: REPO_ROOT };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg !== "--root") throw new Error(`unknown argument "${arg}"`);
    const value = argv[++index];
    if (!value || value.startsWith("--")) throw new Error("--root needs a directory");
    options.root = path.resolve(value);
  }
  return options;
}

function main(argv) {
  const { files, findings } = checkPages(parseArgs(argv).root);
  for (const finding of findings) {
    console.log(`  ${finding.file}:${finding.line}  "${finding.phrase}"`);
  }
  if (findings.length > 0) {
    console.log(
      `public-wording: FAIL — ${findings.length} statement(s) about a later release in ` +
        `${files.length} page(s): say what is public and what is internal today.`,
    );
    return 1;
  }
  console.log(`public-wording: OK — ${files.length} page(s).`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`public-wording: ${error.message}`);
    process.exitCode = 2;
  }
}
