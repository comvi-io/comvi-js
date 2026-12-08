import { describe, it, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, promises as fs } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CLI_VERSION } from "../../src/utils/version";
import { makeTempDir, removeTempDirs } from "../helpers";

/**
 * `src/cli/index.ts` wires commander and the env preAction hook at module scope
 * and calls `program.parse()` on import, so it cannot be driven in-process — an
 * import would parse vitest's own argv. These cases run the BUILT bin instead,
 * which is also the only way to observe the real process exit codes.
 *
 * Needs `pnpm build` (turbo's `test` task depends on it); skipped rather than
 * failed when dist is absent, so a direct `pnpm test` on a clean checkout works.
 */

const PKG_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const BIN = join(PKG_ROOT, "bin", "comvi.js");
const BUILT_CLI = join(PKG_ROOT, "dist", "cli.js");

interface CliRun {
  status: number | null;
  stdout: string;
  stderr: string;
}

function runCli(args: string[], options: { cwd?: string; env?: Record<string, string> } = {}) {
  const env = { ...process.env, ...options.env };
  for (const key of ["COMVI_API_KEY", "COMVI_API_BASE_URL", "COMVI_DEBUG", "COMVI_NO_ENV"]) {
    if (!(key in (options.env ?? {}))) {
      delete env[key];
    }
  }

  const result = spawnSync(process.execPath, [BIN, ...args], {
    cwd: options.cwd ?? PKG_ROOT,
    encoding: "utf8",
    env,
    timeout: 30_000,
  });

  return { status: result.status, stdout: result.stdout, stderr: result.stderr } satisfies CliRun;
}

/** The fixtures that run `/bin/sh` (no such shell on native Windows). */
const POSIX_ONLY = process.platform === "win32";

/** Command names from the `Commands:` section, ignoring wrapped description lines. */
function listedCommands(help: string): string[] {
  const section = help.split("Commands:")[1] ?? "";
  return [...section.matchAll(/^ {2}(\S+)/gm)].map((match) => match[1]);
}

describe.skipIf(!existsSync(BUILT_CLI))("comvi entry point (built bin)", () => {
  afterEach(removeTempDirs);

  // Usage errors share exit 4 with every other invalid input; commander's own
  // code, 1, means "conflict or mismatch" in this CLI.
  it.each([
    ["an unknown command", ["frobnicate"]],
    ["an unknown option", ["pull", "--frobnicate"]],
    ["an option missing its value", ["push", "--force-mode"]],
    ["an unknown translate option", ["translate", "--frobnicate"]],
  ])("exits 4 for %s", (_label, args) => {
    expect(runCli(args).status).toBe(4);
  });

  it.each([["--source"], ["-s"]])("exits 4 for the removed check flag %s", (flag) => {
    const run = runCli(["check", flag, "en"]);

    expect(run.status).toBe(4);
    expect(run.stderr).toContain("--source was renamed --source-locale");
  });

  it.each([["--help"], ["pull", "--help"]])("exits 0 for %s", (...args) => {
    expect(runCli(args).status).toBe(0);
  });

  it("prints the package version for --version", () => {
    const run = runCli(["--version"]);

    expect(run.status).toBe(0);
    expect(run.stdout.trim()).toBe(CLI_VERSION);
  });

  it("registers every command, in order, on the root program", () => {
    const run = runCli(["--help"]);

    expect(run.status).toBe(0);
    expect(listedCommands(run.stdout)).toEqual([
      "init",
      "typegen",
      "pull",
      "push",
      "translate",
      "check",
      "help",
    ]);
  });

  it("lists every check flag in `check --help`", () => {
    const run = runCli(["check", "--help"]);

    expect(run.status).toBe(0);
    for (const flag of [
      "-c, --config",
      "-p, --path",
      "--file-template",
      "--source-locale",
      "-l, --locale",
      "-n, --ns",
      "--format",
      "--identical",
      "--no-fail",
      "--strict",
    ]) {
      expect(run.stdout).toContain(flag);
    }
  });

  it("prints a parseable JSON report from the bin, progress on stderr only", () => {
    const run = runCli([
      "check",
      "--path",
      join(PKG_ROOT, "tests/fixtures/check/hollama-shape"),
      "--format",
      "json",
    ]);

    expect(run.status).toBe(1);
    expect(JSON.parse(run.stdout)).toMatchObject({ version: 2, keys: 20, ok: false });
    expect(run.stderr).toContain("Reading");
  });

  it("loads no .env for check: it never reads the API variables", async () => {
    const dir = await makeTempDir("comvi-check-env");
    await fs.writeFile(join(dir, "package.json"), "{}");
    await fs.writeFile(join(dir, ".env"), "COMVI_API_KEY=from-dotenv\n");
    await fs.mkdir(join(dir, "src/locales"), { recursive: true });
    await fs.writeFile(join(dir, "src/locales/en.json"), '{"a":"A"}');

    const run = runCli(["check"], { cwd: dir, env: { COMVI_DEBUG: "1" } });

    expect(run.status).toBe(0);
    expect(run.stderr).not.toContain("loaded env from");
  });

  it("exits 4 on an unknown check option, a usage error like every command's", () => {
    expect(runCli(["check", "--nope"]).status).toBe(4);
  });

  it("refuses a missing dotenv file with our own exit 4, not node's exit 9", async () => {
    const dir = await makeTempDir("comvi-entry");
    const missing = join(dir, "absent.env");

    const run = runCli(["--dotenv", missing, "typegen", "-c", join(dir, "none.json")]);

    expect(run.status).toBe(4);
    expect(run.stderr).toContain(`✗ --dotenv points to a missing file: ${missing}`);
  });

  it("loads the file named by --dotenv before the command runs", async () => {
    const dir = await makeTempDir("comvi-entry");
    const dotenvFile = join(dir, "custom.env");
    await fs.writeFile(dotenvFile, "COMVI_API_KEY=from-dotenv\n");

    const run = runCli(["--dotenv", dotenvFile, "typegen", "-c", join(dir, "none.json")], {
      env: { COMVI_DEBUG: "1" },
    });

    expect(run.stderr).toContain(`[@comvi/cli] loaded env from ${dotenvFile} (1 added, 0 skipped`);
  });

  it("loads nothing when COMVI_NO_ENV=1 is set, even with a .env next to it", async () => {
    const dir = await makeTempDir("comvi-entry");
    await fs.writeFile(join(dir, ".env"), "COMVI_API_KEY=from-dot-env\n");

    const run = runCli(["typegen", "-c", join(dir, "none.json")], {
      cwd: dir,
      env: { COMVI_DEBUG: "1", COMVI_NO_ENV: "1" },
    });

    expect(run.stderr).not.toContain("loaded env from");
    expect(run.stderr).toContain("✗ Error: Config file not found");
  });

  it("loads nothing when --no-dotenv is given, even with a .env next to it", async () => {
    const dir = await makeTempDir("comvi-entry");
    await fs.writeFile(join(dir, ".env"), "COMVI_API_KEY=from-dot-env\n");

    const run = runCli(["--no-dotenv", "typegen", "-c", join(dir, "none.json")], {
      cwd: dir,
      env: { COMVI_DEBUG: "1" },
    });

    expect(run.stderr).not.toContain("loaded env from");
    expect(run.stderr).toContain("✗ Error: Config file not found");
  });

  // The `typegen --check` hint is pasted into a shell: the shell must hand the CLI the values
  // this run was given, global options included (`--dotenv` picks the platform project), each
  // as written (`--from .` stays `.`) and never read as a flag (`./-locales` keeps its `./`; a
  // value given as `--out=-x` stays attached).
  const quoted = "it's & $HOME `x`";
  it.skipIf(POSIX_ONLY).each([
    {
      label: "--dotenv with a space",
      args: ["--dotenv", ".env staging", "typegen", "--from", quoted, "--out", "out dir/i.d.ts"],
    },
    {
      label: "--no-dotenv",
      args: ["--no-dotenv", "typegen", "--from", quoted, "--out", "out dir/i.d.ts"],
    },
    { label: "--from ./-locales", args: ["typegen", "--from", "./-locales"] },
    {
      label: "values that start with -",
      args: [
        "--dotenv=-env",
        "typegen",
        "--from=-locales",
        "--out=-i18n.d.ts",
        "--config=-rc.json",
      ],
    },
    { label: "--from . in the catalog folder", args: ["typegen", "--from", "."], cwd: "-locales" },
    { label: "a value that starts with =", args: ["typegen", "--from", "=staging"] },
  ])("the typegen --check hint, run by sh and zsh, repeats this run's argv ($label)", async (run) => {
    const root = await makeTempDir("comvi-hint");
    await fs.writeFile(
      join(root, "package.json"),
      JSON.stringify({ name: "app", dependencies: { "@comvi/core": "^0.8.0" } }),
    );
    await fs.writeFile(join(root, ".env staging"), "COMVI_HINT_PROBE=1\n");
    await fs.writeFile(join(root, "-rc.json"), "{}");
    await fs.writeFile(join(root, "-env"), "COMVI_HINT_PROBE=1\n");
    for (const folder of [quoted, "-locales", "=staging"]) {
      await fs.mkdir(join(root, folder));
      await fs.writeFile(join(root, folder, "en.json"), JSON.stringify({ a: "A" }));
    }
    const dir = join(root, run.cwd ?? "");
    const { args } = run;

    const stale = runCli([...args, "--check"], { cwd: dir });
    expect(stale.status, stale.stderr).toBe(1);
    const hint = /To update, run: (.*)\n/.exec(stale.stderr)?.[1];
    expect(hint, stale.stderr).toMatch(/^comvi /);

    // zsh (macOS's login shell) reads a bare word that starts with `=` as a command lookup.
    for (const sh of ["/bin/sh", ...(existsSync("/bin/zsh") ? ["/bin/zsh"] : [])]) {
      const shell = (prelude: string) =>
        spawnSync(sh, ["-c", `${prelude}\n${hint}`, "sh", process.execPath, BIN], {
          cwd: dir,
          encoding: "utf8",
          timeout: 30_000,
        });
      const argv = shell(`comvi() { for a in "$@"; do printf '%s\\0' "$a"; done; }`);
      expect(argv.stdout.split("\0").slice(0, -1), `${sh}: ${argv.stderr}`).toEqual(args);

      const ran = shell(`node="$1"; bin="$2"; comvi() { "$node" "$bin" "$@"; }`);
      expect(ran.status, `${sh}: ${ran.stderr}`).toBe(0);
    }
    expect(runCli([...args, "--check"], { cwd: dir }).status).toBe(0);
  });

  // The binary's console escapes a bidirectional mark (U+200F) as `\u200f`, which a command line
  // would carry as six characters: the hint lists the arguments as JSON, which reads back the
  // same, on every platform (Windows included: this is its fallback for any such value).
  it("the typegen --check hint for a value the console escapes lists the arguments as JSON", async () => {
    const root = await makeTempDir("comvi-hint-bidi");
    await fs.writeFile(
      join(root, "package.json"),
      JSON.stringify({ name: "app", dependencies: { "@comvi/core": "^0.8.0" } }),
    );
    const folder = "loc\u200fales";
    await fs.mkdir(join(root, folder));
    await fs.writeFile(join(root, folder, "en.json"), JSON.stringify({ a: "A" }));
    const args = ["typegen", "--from", folder];

    const stale = runCli([...args, "--check"], { cwd: root });
    expect(stale.status, stale.stderr).toBe(1);
    const listed = /To update, run comvi with these arguments: (.*)\n/.exec(stale.stderr)?.[1];
    expect(listed, stale.stderr).toBeDefined();
    const parsed = JSON.parse(listed!) as string[];
    expect(parsed).toEqual(args);

    expect(runCli(parsed, { cwd: root }).status).toBe(0);
    expect(runCli([...args, "--check"], { cwd: root }).status).toBe(0);
  });

  // The Windows binary (`process.platform` set to `win32` before the CLI loads, as the unit
  // tests pass it): an ordinary path with a space, which POSIX quoting would print as a command
  // line cmd.exe and PowerShell read differently, gets the argument list, and that list re-runs.
  it("the typegen --check hint of the Windows binary for a path with a space lists the arguments, which re-run", async () => {
    const root = await makeTempDir("comvi-hint-win32");
    await fs.writeFile(
      join(root, "package.json"),
      JSON.stringify({ name: "app", dependencies: { "@comvi/core": "^0.8.0" } }),
    );
    await fs.mkdir(join(root, "my locales"));
    await fs.writeFile(join(root, "my locales", "en.json"), JSON.stringify({ a: "A" }));
    const env = {
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=data:text/javascript,Object.defineProperty(process,'platform',{value:'win32'})`,
    };
    const args = ["typegen", "--from", "my locales"];

    const stale = runCli([...args, "--check"], { cwd: root, env });
    expect(stale.status, stale.stderr).toBe(1);
    expect(stale.stderr).not.toContain("To update, run: comvi");
    const listed = /To update, run comvi with these arguments: (.*)\n/.exec(stale.stderr)?.[1];
    expect(listed, stale.stderr).toBeDefined();
    const parsed = JSON.parse(listed!) as string[];
    expect(parsed).toEqual(args);

    expect(runCli(parsed, { cwd: root, env }).status).toBe(0);
    expect(runCli([...args, "--check"], { cwd: root, env }).status).toBe(0);
  });

  // The README snippet gate judges `comvi …` commands against flags it reads from this
  // package's source, without a build: what it reads is what --help lists.
  it("the snippet gate's flag list of each command is the one --help prints", async () => {
    const surface = (await import(
      pathToFileURL(join(PKG_ROOT, "../../scripts/docs-snippets/surface.mjs")).href
    )) as {
      loadCliSurface(root: string): {
        global: Set<string>;
        commands: Map<string, Set<string> | null>;
      } | null;
    };
    const cli = surface.loadCliSurface(join(PKG_ROOT, "../.."))!;
    const flagsOf = (help: string) =>
      [...new Set(help.match(/(?<=^|[\s,])--?[A-Za-z][\w-]*/gm))].sort();

    const help = runCli(["--help"]).stdout;
    expect({
      commands: listedCommands(help)
        .filter((name) => name !== "help")
        .sort(),
    }).toEqual({
      commands: [...cli.commands.keys()].sort(),
    });
    expect(flagsOf(help.split("Commands:")[0])).toEqual([...cli.global].sort());
    for (const [name, flags] of cli.commands) {
      expect({ name, flags: flagsOf(runCli([name, "--help"]).stdout) }).toEqual({
        name,
        flags: [...(flags ?? [])].sort(),
      });
    }
  });

  // A CI step that reads its input late: the report waits in the pipe. Exiting before stdout
  // drained cut it short (macOS writes to a pipe asynchronously; Linux writes synchronously).
  it.skipIf(POSIX_ONLY)("check --format json reaches a slow pipe reader whole", async () => {
    const root = await makeTempDir("comvi-pipe");
    await fs.mkdir(join(root, "locales"));
    const keys = Object.fromEntries(
      Array.from({ length: 9000 }, (_, i) => [`app.settings.translation${i}`, `Message ${i}`]),
    );
    await fs.writeFile(join(root, "locales", "en.json"), JSON.stringify(keys));
    await fs.writeFile(join(root, "locales", "de.json"), "{}");

    const piped = spawnSync(
      "/bin/sh",
      [
        "-c",
        '"$0" "$1" check --path locales --format json | (sleep 1 && cat)',
        process.execPath,
        BIN,
      ],
      { cwd: root, encoding: "utf8", maxBuffer: 16_000_000, timeout: 60_000 },
    );

    expect(JSON.parse(piped.stdout).summary.missing).toBe(9000);
  }, 60_000);
});
