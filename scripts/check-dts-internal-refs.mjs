#!/usr/bin/env node
// Published declaration files must explain the API to a user, not cite the project's
// own process: review rounds, lots, tickets, owner decisions, design-section numbers.
// Those comments reach a user's editor tooltips through every `.d.ts` in the tarball.
//
// This gate packs every publishable `packages/*` package with `pnpm pack` (the same
// tarball a user installs), reads each `.d.ts` / `.d.mts` / `.d.cts` inside it and its
// README.md (the npm page), and fails on any match of DTS_INTERNAL_REF, DOC_INTERNAL_REF,
// DTS_REVIEW_FORM, DTS_PLAN_REF or DTS_PROCESS_LABEL, printing package, file:line and the text. Other packed files (JS, maps,
// the manifest) are not scanned.
//
//   node scripts/check-dts-internal-refs.mjs           # every publishable package
//   node scripts/check-dts-internal-refs.mjs core vue  # only the named packages
//
// The pattern may only be made stricter. On top of the release plan's pattern it also
// catches `design §` wrapped across a comment line, `synthesis §n` and a dated `owner 30.10`,
// and (lot D1-Next fix round) lot labels with a letter (`lot B`, `lot D1`), review items
// (`review S3`, `review round`), `core request`, `fix round`, `the brief` and item labels such
// as `D1`, `C1-Next`, `B1`.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { Parser } from "tar";
import { TYPED_PACKAGES } from "../tooling/typed-packages.mjs";
import { isMain } from "../tooling/is-main.mjs";

export const DTS_INTERNAL_REF =
  /\bR[0-9]+-[0-9]+|\blot [0-9]|\breview [AB]\b|owner (decision|brief)|\bCodex\b|\bCOM-[0-9]+|\bMEDIUM [0-9]|\(H[0-9]+\)|design[\s*]+§|\bsynthesis §|\bowner [0-9]+\.[0-9]+/g;

/**
 * Process labels (lot D1-Next fix round): a lot with a letter (`lot B`, `lot D1`), a review item
 * (`review S3`, `review round`), `core request`, `fix round`, `the brief`, and an item label such
 * as `D1`, `C1-Next`, `B1` (not `%C3` in a percent-encoding, not Nuxt's server framework `H3`, not
 * a size such as `5 B`).
 */
export const DTS_PROCESS_LABEL =
  /\b[Ll]ot[\s*]+[A-Z][A-Za-z0-9-]*\b|\breview [A-Z][0-9]+\b|\breview round\b|\bcore request\b|\bfix round\b|\bthe brief\b|(?<![%\w-])(?!H3\b)[A-K][0-9](?:-(?:Next|Nuxt|core))?\b/g;

/**
 * Plan, contract and review references the release review (R) found shipping (`routing contract
 * 5.4`, `B1r2 item 2`, `Lot 6a:`, `owner, 30.11.2026`, `plan rev 14`, `design note D.7`, a plan
 * section number in parentheses such as `(5.3)`, `a later 0.8 release`, `workspace-private`), and
 * any section sign. Not a version or a size: `(5.3)` alone in parentheses is a section, `Next 15.5
 * (webpack)` and `(5.6 or newer)` are not.
 */
export const DOC_INTERNAL_REF =
  /\bcontract\s+[0-9]+\.[0-9]+|§|\bplan rev\b|\bplan [0-9]+\.[0-9]+|\bdesign note\b|\blater 0\.[0-9]+ release\b|\b[Ww]orkspace-private\b|\b[Ll]ot\s+[0-9]|\b[A-Z][0-9]+r[0-9]*\b|\bowner,?\s+[0-9]{1,2}\.[0-9]{1,2}\b|\(\s*[1-9][0-9]?\.[0-9]{1,2}[a-z]?\s*\)|\bdecision\s+[0-9]+\.[0-9]+|\bround [0-9]+\b/g;

/**
 * Review and plan references in the forms a second pass found shipping: a critic or an owner's
 * word (`the critic's revision 10`, `is the owner's`), a review item (`review R2b`, `review item
 * 14`, `review 7`), a plan revision (`rev 14`), a section number opening a parenthesis with more
 * words (`(5.4 with …)`, not `(5.6 or newer)`), closing one after a comma or a word (`…, 5.3)`,
 * `(the 5.10)`), followed by a word of the plan (`5.3 for a page`, `5.4:`), and an item label in a
 * parenthesis or a list (`(S2)`, `, N7)`, `(M1:`, `// S2: `), and a design-note section (`B.1`, `D.5`).
 * A version after a product name is not a section (`Nuxt 3.10:`, `Vue 3.5:`, `(TypeScript 5.9,
 * 6.0)`), and Solid's reactive owner is not the project's owner (`the owner's` is).
 */
export const DTS_REVIEW_FORM =
  /\bcritic\b|\bthe owner's\b|\breview\s+(?:item\s+)?[A-Z]?[0-9]+[a-z]?\b|\brev(?:ision)?\s+[0-9]+\b|\(\s*[2-9]\.[0-9]{1,2}\s+(?:with|and|of|in|for|the|plus|item)\b|(?<!\b(?:Nuxt|nuxi|Nitro|Vue|vue-router|React|Solid|Svelte|Next|Vite|TypeScript|Node)\s[0-9][0-9.]*)(?:,|\bthe)[\s*]+[0-9]\.[0-9]{1,2}\s*\)|(?<![\w.^~=<>v-])(?<!\b(?:Nuxt|nuxi|Nitro|Vue|vue-router|React|Solid|Svelte|Next|Vite|TypeScript|Node)\s)[2-9]\.[0-9]{1,2}(?::\s|\s+for\s+a\b)|[(,]\s*[SNMLRX][0-9]{1,2}[a-z]?\s*[):]|(?<![\w.])[A-E]\.[0-9](?![\w.])|(?:\/\/|\*)[ \t]*[SNMLRX][0-9]{1,2}[a-z]?:\s/g;

/**
 * References to internal documents and to the process in the forms a third pass found: a section
 * of the design or the routing contract (`Stages 0–6 of the design`, `U` of the routing
 * contract), what the plan says, a probe by its number (`probe F.1 #7`, `probe #4`), a review
 * or a pass by its order (`the first review`, `the second pass`), an owner's decision (`as the
 * owner decided`, `decision 14`), the orchestrator or an executor, a review or fix file (`REV3`,
 * `FIX-r3`) and a date (`(04.11.2026)`). Not the app's design system, nor a Promise executor.
 */
export const DTS_PLAN_REF =
  /\b(?:of )?the design\b(?! system)|\brouting contract\b|\bthe plan says\b|\bprobe\s+[A-Z#0-9]|\bthe (?:first|second|third) (?:review|pass)\b|\bas the owner decided\b|\bdecision\s+[0-9]+\b|\borchestrator\b|(?<!\bPromise )\bexecutor\b|\bREV[0-9]|\bFIX-r[0-9]|\b[0-3][0-9]\.[01][0-9]\.[0-9]{4}\b/g;

/**
 * Packages whose declarations still carry process labels another lot removes, with the reason;
 * the release plan's pattern above still applies to them. An entry is removed with its cleanup.
 */
export const LABELS_PENDING = {};

export function isDeclarationFile(file) {
  return /\.d\.(ts|mts|cts)$/.test(file);
}

/** What a user reads: every declaration file and the package's README (npm's page). */
const isScanned = (file) => isDeclarationFile(file) || file === "README.md";

/**
 * Every match of DTS_INTERNAL_REF in the declaration files of `files`
 * (a Map of package-relative path → text), as { file, line, text }.
 */
export function scanDeclarations(files, { labels = true } = {}) {
  const matches = [];
  for (const [file, text] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
    if (!isScanned(file)) continue;
    // The whole text, not line by line: a reference may be wrapped across two lines.
    const lines = text.split("\n");
    const found = [
      ...text.matchAll(DTS_INTERNAL_REF),
      ...text.matchAll(DOC_INTERNAL_REF),
      ...text.matchAll(DTS_REVIEW_FORM),
      ...text.matchAll(DTS_PLAN_REF),
      ...(labels ? text.matchAll(DTS_PROCESS_LABEL) : []),
    ];
    // One match per stretch of text: two patterns that hit one reference report it once.
    let end = -1;
    for (const match of found.sort((a, b) => a.index - b.index)) {
      if (match.index < end) continue;
      end = match.index + match[0].length;
      const line = text.slice(0, match.index).split("\n").length;
      matches.push({ file, line, text: match[0], source: lines[line - 1].trim() });
    }
  }
  return matches;
}

/** The files of a `.tgz` as a Map of path (without the `package/` prefix) → text. */
export async function readTarball(tarballPath) {
  const files = new Map();
  const parser = new Parser();
  const done = new Promise((resolve, reject) => {
    parser.on("entry", (entry) => {
      if (entry.type !== "File") {
        entry.resume();
        return;
      }
      const name = entry.path.replace(/^[^/]+\//, "");
      const chunks = [];
      entry.on("data", (chunk) => chunks.push(chunk));
      entry.on("end", () => files.set(name, Buffer.concat(chunks).toString("utf8")));
    });
    parser.on("end", resolve);
    parser.on("error", reject);
  });
  parser.end(gunzipSync(readFileSync(tarballPath)));
  await done;
  return files;
}

/**
 * Scan one tarball. A typed package (`requireDeclarations`) whose tarball holds no
 * declaration file is an error, not a pass: there would be nothing to scan.
 */
export async function scanTarball(tarballPath, { requireDeclarations = true, labels = true } = {}) {
  const files = await readTarball(tarballPath);
  if (requireDeclarations && ![...files.keys()].some(isDeclarationFile)) {
    throw new Error(`${path.basename(tarballPath)}: no declaration file in the tarball`);
  }
  return scanDeclarations(files, { labels });
}

function packTarball(packageDir, destDir) {
  execFileSync("pnpm", ["pack", "--pack-destination", destDir], {
    cwd: packageDir,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const tgz = readdirSync(destDir).filter((file) => file.endsWith(".tgz"));
  if (tgz.length !== 1) throw new Error(`expected one .tgz in ${destDir}, found ${tgz.length}`);
  return path.join(destDir, tgz[0]);
}

function publishablePackageDirs(root, only) {
  const packagesDir = path.join(root, "packages");
  return readdirSync(packagesDir)
    .sort()
    .map((name) => path.join(packagesDir, name))
    .filter((dir) => existsSync(path.join(dir, "package.json")))
    .filter(
      (dir) => JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")).private !== true,
    )
    .filter((dir) => only.length === 0 || only.includes(path.basename(dir)));
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const only = process.argv.slice(2);
  const active = publishablePackageDirs(root, only);
  if (active.length === 0) throw new Error("no package to scan");
  let total = 0;
  for (const packageDir of active) {
    const name = JSON.parse(readFileSync(path.join(packageDir, "package.json"), "utf8")).name;
    const tmp = mkdtempSync(path.join(tmpdir(), "comvi-dts-refs-"));
    try {
      // `@comvi/editor` ships a script bundle without types; it is packed and scanned too.
      const matches = await scanTarball(packTarball(packageDir, tmp), {
        requireDeclarations: TYPED_PACKAGES.includes(path.basename(packageDir)),
        labels: !LABELS_PENDING[name],
      });
      if (LABELS_PENDING[name])
        console.error(`${name}: process labels not checked yet: ${LABELS_PENDING[name]}`);
      total += matches.length;
      for (const m of matches) {
        console.log(`${name} ${m.file}:${m.line}  ${JSON.stringify(m.text)}  | ${m.source}`);
      }
      console.error(`${name}: ${matches.length} match(es)`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  if (total > 0) {
    console.error(
      `\ncheck:dts-internal-refs: ${total} internal reference(s) in published declarations. ` +
        "Rewrite the source comment so it explains the behaviour without citing the process.",
    );
    process.exit(1);
  }
  console.error(`check:dts-internal-refs: ${active.length} package(s) clean.`);
}

if (isMain(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
