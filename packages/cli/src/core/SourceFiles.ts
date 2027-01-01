import { promises as fs } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { ErrorCodes, TypegenError } from "../utils/errors";

/** The files `check --unused` reads: scripts, components, and templates read as text. */
const SOURCE_FILE = /\.(?:[cm]?[jt]s|[jt]sx|vue|svelte|astro|mdx|html)$/;
/** Declarations hold types, not uses (the generated one lists every key); a minified file has no names. */
const NEVER_READ = /\.d\.(?:[^./]+\.)?[cm]?ts$|\.min\.[cm]?js$/;
const NEVER_ENTERED = new Set([
  "node_modules",
  ".git",
  ".next",
  ".nuxt",
  ".output",
  ".nitro",
  ".svelte-kit",
  ".vercel",
  ".netlify",
  ".turbo",
  ".cache",
  ".astro",
  ".vinxi",
  ".yarn",
]);
/** Build output, when it lies beside a `package.json`: elsewhere it may be a route or a feature. */
const BUILD_OUTPUT = new Set(["dist", "build", "out", "coverage"]);

const posix = (path: string) => (sep === "/" ? path : path.split(sep).join("/"));

/** `*`, `?`, `[…]` and `**` as git reads them, plus `{a,b}` when `braces` is set. */
function globSource(glob: string, braces: boolean): string {
  let out = "";
  let depth = 0;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (glob.startsWith("**/", i) && (i === 0 || glob[i - 1] === "/")) {
      out += "(?:.*/)?";
      i += 2;
    } else if (glob.startsWith("**", i)) {
      out += ".*";
      i++;
    } else if (c === "*") out += "[^/]*";
    else if (c === "?") out += "[^/]";
    else if (c === "[" && glob.indexOf("]", i + 2) > 0) {
      const end = glob.indexOf("]", i + 2);
      out += `[${glob
        .slice(i + 1, end)
        .replace(/^!/, "^")
        .replace(/[\\[]/g, "\\$&")}]`;
      i = end;
    } else if (braces && c === "{" && glob.indexOf("}", i) > 0) {
      out += "(?:";
      depth++;
    } else if (depth > 0 && c === "}") {
      out += ")";
      depth--;
    } else if (depth > 0 && c === ",") out += "|";
    else {
      const literal = c === "\\" && i + 1 < glob.length ? glob[++i] : c;
      out += literal.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
    }
  }
  return out;
}

interface IgnoreRule {
  /** The directory the pattern is relative to. */
  base: string;
  test: RegExp;
  negated: boolean;
  directoryOnly: boolean;
}

/** A pattern `RegExp` refuses, as in `[z-a]`. */
function invalidPattern(pattern: string): never {
  throw inputError(`"${pattern}" is not a valid pattern`);
}

/** The rules of `exclude`, or of one `.gitignore`: git skips a pattern it cannot read. */
function ignoreRules(
  lines: string[],
  base: string,
  braces: boolean,
  onInvalid: (pattern: string) => void,
): IgnoreRule[] {
  const rules: IgnoreRule[] = [];
  for (const line of lines) {
    let pattern = line.replace(/\r$/, "").replace(/(?<!\\)[ \t]+$/, "");
    if (pattern === "" || pattern.startsWith("#")) continue;
    const negated = pattern.startsWith("!");
    if (negated) pattern = pattern.slice(1);
    const directoryOnly = pattern.endsWith("/");
    if (directoryOnly) pattern = pattern.slice(0, -1);
    const anchored = pattern.includes("/");
    try {
      const source = globSource(pattern.replace(/^\.?\//, ""), braces);
      rules.push({
        base,
        test: new RegExp(anchored ? `^${source}$` : `^(?:.*/)?${source}$`),
        negated,
        directoryOnly,
      });
    } catch {
      onInvalid(line);
    }
  }
  return rules;
}

/** The last matching rule decides, as in git. */
function isIgnored(path: string, isDirectory: boolean, rules: IgnoreRule[]): boolean {
  for (let i = rules.length - 1; i >= 0; i--) {
    const rule = rules[i];
    if (rule.directoryOnly && !isDirectory) continue;
    if (rule.test.test(posix(relative(rule.base, path)))) return !rule.negated;
  }
  return false;
}

async function gitignoreOf(dir: string): Promise<IgnoreRule[]> {
  const text = await fs.readFile(join(dir, ".gitignore"), "utf-8").catch(() => "");
  return ignoreRules(text.split("\n"), dir, false, () => {});
}

const exists = (path: string) =>
  fs.stat(path).then(
    () => true,
    () => false,
  );

/** The `.gitignore` files above `dir`, up to the root of its repository, or to `base` without one. */
async function inheritedRules(dir: string, base: string): Promise<IgnoreRule[]> {
  let chain: string[] = [];
  for (let at = dir; ; at = dirname(at)) {
    if (await exists(join(at, ".git"))) break;
    if (dirname(at) === at) {
      chain = chain.filter((above) => above === base || above.startsWith(base + sep));
      break;
    }
    chain.unshift(dirname(at));
  }
  return (await Promise.all(chain.map(gitignoreOf))).flat();
}

const inputError = (message: string) => new TypegenError(message, ErrorCodes.VALIDATION_FAILED);

export interface SourceFilesOptions {
  /** Directories, files or globs, absolute or relative to `base`. */
  src: string[];
  /** Patterns written as in a `.gitignore`, relative to `base`. */
  exclude: string[];
  base: string;
  /** Files never read, whatever `src` names: the generated declaration. */
  skip: string[];
}

/**
 * The source files under `src`, absolute and sorted. `.gitignore` files are honoured, a
 * directory that `src` names is read even when one of them ignores it. An entry that names
 * nothing is an input error: a typo would turn every key into an unused one.
 */
export async function listSourceFiles(options: SourceFilesOptions): Promise<string[]> {
  const { base } = options;
  const excluded = ignoreRules(options.exclude, base, true, invalidPattern);
  /** As git: a file is out when a folder above it is. */
  const isExcluded = (path: string, isDirectory: boolean): boolean =>
    path !== base &&
    path !== dirname(path) &&
    (isIgnored(path, isDirectory, excluded) || isExcluded(dirname(path), true));
  const skip = new Set(options.skip.map((path) => resolve(path)));
  const files = new Set<string>();

  for (const entry of options.src) {
    const path = resolve(base, entry);
    const stat = await fs.stat(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT" || error.code === "ENOTDIR") return undefined;
      throw error;
    });
    const found: string[] = [];
    if (stat?.isFile()) {
      if (!SOURCE_FILE.test(path)) throw inputError(`${entry} is not a source file check reads`);
      if (!NEVER_READ.test(basename(path)) && !isExcluded(path, false)) found.push(path);
    } else if (stat) {
      if (!isExcluded(path, true)) await walk(path, base, found, excluded);
    } else {
      const magic = entry.search(/[*?[{]/);
      if (magic < 0) throw inputError(`the source path ${entry} does not exist`);
      const root = resolve(base, entry.slice(0, entry.lastIndexOf("/", magic) + 1) || ".");
      if (!(await exists(root))) throw inputError(`the source path ${entry} matches no file`);
      let test: RegExp;
      try {
        test = new RegExp(`^${globSource(entry.slice(entry.lastIndexOf("/", magic) + 1), true)}$`);
      } catch {
        invalidPattern(entry);
      }
      const named = (file: string) => test.test(posix(relative(root, file)));
      if (!isExcluded(root, true)) await walk(root, base, found, excluded, named);
    }
    for (const file of found) if (!skip.has(file)) files.add(file);
    if (found.length === 0) {
      throw inputError(
        `no source files in ${entry}: name the folders that use the translations with --src or "check.src" in .comvirc.json`,
      );
    }
  }
  return [...files].sort();
}

async function walk(
  root: string,
  base: string,
  found: string[],
  excluded: IgnoreRule[],
  named: (file: string) => boolean = () => true,
): Promise<void> {
  /** The directories being read, by real path: a linked one may lead back to one of them. */
  const open = new Set<string>();
  /** The real paths of `found`: a file with two names is read once, by the first not left out. */
  const known = new Set<string>();
  /** The directories, by real path, that no pattern left anything out of: read once. */
  const whole = new Set<string>();
  let leftOut = 0;
  const enter = async (dir: string, inherited: IgnoreRule[]): Promise<void> => {
    const real = await fs.realpath(dir);
    if (whole.has(real)) return;
    // Left out of this reading alone: by another way the folder may be read.
    if (open.has(real)) {
      leftOut++;
      return;
    }
    open.add(real);
    const before = leftOut;
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const rules = [...inherited, ...(await gitignoreOf(dir))];
    const isPackage = entries.some((entry) => entry.name === "package.json");
    const isOut = (path: string, isDirectory: boolean) =>
      isIgnored(path, isDirectory, rules) || isIgnored(path, isDirectory, excluded);
    for (const entry of entries) {
      if (NEVER_ENTERED.has(entry.name) || (isPackage && BUILD_OUTPUT.has(entry.name))) continue;
      const path = join(dir, entry.name);
      let kind: { isDirectory(): boolean; isFile(): boolean } = entry;
      if (entry.isSymbolicLink()) {
        if (isOut(path, true) && isOut(path, false)) {
          leftOut++;
          continue;
        }
        // A link to nothing is no file. One that may not be followed stops the check, as a folder
        // that may not be read does: the keys behind it would be listed.
        const target = await fs.stat(path).catch((error: NodeJS.ErrnoException) => {
          if (error.code && /^(?:ENOENT|ENOTDIR|ELOOP)$/.test(error.code)) return undefined;
          throw error;
        });
        if (!target) continue;
        kind = target;
      }
      if (kind.isDirectory()) {
        if (isOut(path, true)) leftOut++;
        else await enter(path, rules);
      } else if (
        kind.isFile() &&
        SOURCE_FILE.test(basename(path)) &&
        !NEVER_READ.test(basename(path))
      ) {
        if (isOut(path, false) || !named(path)) {
          leftOut++;
          continue;
        }
        const file = entry.isSymbolicLink() ? await fs.realpath(path) : join(real, entry.name);
        if (!known.has(file)) found.push(path);
        known.add(file);
      }
    }
    open.delete(real);
    if (leftOut === before) whole.add(real);
  };
  await enter(root, await inheritedRules(root, base));
}
