import { promises as fs } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCheckCommand } from "../src/commands/check";
import { findKeyUsage } from "../src/core/KeyUsage";
import { listSourceFiles } from "../src/core/SourceFiles";
import {
  captureConsole,
  makeTempDir,
  removeTempDirs,
  stubProcessExit,
  type ConsoleCapture,
} from "./helpers";

// The real one, but for the test of a failure nothing on disk can cause.
vi.mock("../src/core/KeyUsage", { spy: true });

/** `comvi check --unused` over a real app in a temp directory; `process.exit` is observed. */
describe("comvi check --unused", () => {
  let dir: string;
  let output: ConsoleCapture;
  let progress: string[];

  const write = async (path: string, content: unknown) => {
    await fs.mkdir(dirname(join(dir, path)), { recursive: true });
    await fs.writeFile(
      join(dir, path),
      typeof content === "string" ? content : JSON.stringify(content),
    );
  };

  const run = async (...args: string[]): Promise<number> => {
    stubProcessExit();
    try {
      await createCheckCommand().parseAsync(args, { from: "user" });
    } catch (error) {
      return (error as { exitCode: number }).exitCode;
    }
    throw new Error("comvi check returned without calling process.exit");
  };

  /** The `notInCode` list of a `--format json` run. */
  const listed = async (...args: string[]): Promise<string[]> => {
    await run("--unused", "--format", "json", ...args);
    return JSON.parse(output.log[output.log.length - 1]).usage.notInCode;
  };

  beforeEach(async () => {
    dir = await makeTempDir("comvi-check-unused");
    await write("package.json", { name: "app" });
    await write("src/locales/en.json", { home: "Home", nav: { old: "Old", new: "New" } });
    await write("src/locales/de.json", { home: "Start", nav: { old: "Alt", new: "Neu" } });
    await write("src/app.ts", `t("home");\nt(\`nav.\${x}\`);\n`);
    // Not `process.chdir`: Stryker runs tests in worker threads, which refuse it.
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    progress = [];
    vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
      progress.push(String(chunk));
      return true;
    });
    output = captureConsole();
  });

  afterEach(removeTempDirs);

  describe("report", () => {
    beforeEach(() => write("src/app.ts", `t("home");\nt(\`nav.n\${x}\`);\n`));

    it("text → the keys the code does not name, and the possibly used ones with their place", async () => {
      expect(await run("--unused")).toBe(0);

      expect(output.stdout).toBe(
        [
          "comvi check  ./src/locales  source=en  2 locales  3 keys",
          "en  source: ok",
          "de  ok",
          "code  1 not in the code, 1 possibly used  (1 file in .)",
          "not in the code  nav.old",
          "check these keys by hand before you delete one: the code may put a key together",
          "possibly used  src/app.ts:2  nav.n*  nav.new",
          "✓ no findings — exit 0",
        ].join("\n"),
      );
    });

    it("json → `usage` and the summary beside the fields of version 2", async () => {
      expect(await run("--unused", "--format", "json")).toBe(0);

      const report = JSON.parse(output.stdout);
      expect(report).toMatchObject({ version: 2, keys: 3, errors: 0, warnings: 0, ok: true });
      expect(report.summary).toMatchObject({ missing: 0, unread: 0 });
      expect(report.usage).toEqual({
        src: ["."],
        files: 1,
        notInCode: ["nav.old"],
        openReads: [],
        possiblyUsed: [{ key: "nav.new", file: "src/app.ts", line: 2, pattern: "nav.n*" }],
        unread: [],
      });
    });

    it("without the flag → neither the json nor the text mentions it", async () => {
      await run("--format", "json");
      await run();

      expect(Object.keys(JSON.parse(output.log[0]))).toEqual([
        "version",
        "source",
        "translationsPath",
        "fileTemplate",
        "keys",
        "locales",
        "translationParams",
        "summary",
        "errors",
        "warnings",
        "ok",
      ]);
      expect(JSON.parse(output.log[0]).summary).not.toHaveProperty("unread");
      expect(output.log[1]).toBe(
        [
          "comvi check  ./src/locales  source=en  2 locales  3 keys",
          "en  source: ok",
          "de  ok",
          "✓ no findings — exit 0",
        ].join("\n"),
      );
    });

    it("every key used → says so", async () => {
      await write("src/app.ts", `t("home"); t("nav.old"); t("nav.new");`);

      expect(await run("--unused", "--strict")).toBe(0);

      expect(output.stdout).toContain("code  every key is used  (1 file in .)");
      expect(output.stdout).toContain("✓ no findings — exit 0");
    });

    it("a place that reads any key → the keys no text names, then the place", async () => {
      await write("src/app.ts", `t("home");\nt(key);\nshow("nav.new");\n`);

      expect(await run("--unused")).toBe(0);

      expect(output.stdout).toBe(
        [
          "comvi check  ./src/locales  source=en  2 locales  3 keys",
          "en  source: ok",
          "de  ok",
          "code  1 not in the code, 1 possibly used  (1 file in .)",
          "not in the code  nav.old",
          "check these keys by hand before you delete one: the code may put a key together",
          "1 place reads a key known only at run time: src/app.ts:2",
          "possibly used  src/app.ts:3  nav.new  nav.new",
          "✓ no findings — exit 0",
        ].join("\n"),
      );
    });

    it("json → those keys and the places", async () => {
      await write("src/app.ts", `t("home");\nt(key);\n`);

      await run("--unused", "--format", "json");

      const { usage } = JSON.parse(output.stdout);
      expect(usage.notInCode).toEqual(["nav.new", "nav.old"]);
      expect(usage.openReads).toEqual([{ file: "src/app.ts", line: 2 }]);
    });

    it("more than twenty keys of a place, and places → cut, and how to get the rest", async () => {
      const names = Array.from({ length: 22 }, (_, i) => `k${i + 10}`);
      const many = Object.fromEntries(
        [...names.map((name) => `key.${name}`), "other"].map((name) => [name, "x"]),
      );
      await write("src/locales/en.json", many);
      await write("src/locales/de.json", many);
      await write("src/app.ts", `go(\`key.\${x}\`);${"\nt(key);".repeat(21)}`);

      await run("--unused");

      const places = Array.from({ length: 20 }, (_, i) => `src/app.ts:${i + 2}`);
      expect(output.stdout).toContain(
        `possibly used  src/app.ts:1  key.*  ${names
          .slice(0, 20)
          .map((name) => `key.${name}`)
          .join(", ")}, and 2 more (--format json lists them)\n`,
      );
      expect(output.stdout).toContain(
        `21 places read a key known only at run time: ${places.join(", ")}, and 1 more (--format json lists them)\n`,
      );
    });

    it("no key to list, a place that reads any key → the place is named", async () => {
      await write("src/app.ts", `t("home"); t("nav.old"); t("nav.new");\nt(key);`);

      await run("--unused");

      expect(output.stdout).toContain(
        "code  every key is used  (1 file in .)\n1 place reads a key known only at run time: src/app.ts:2\n",
      );
    });

    it("no place that reads any key → no line about one", async () => {
      await run("--unused");

      expect(output.stdout).not.toContain("known only at run time");
    });

    it("more keys than a call takes arguments → all are printed", async () => {
      const keys = Array.from({ length: 130_000 }, (_, i) => `k${i}`);
      vi.mocked(findKeyUsage).mockResolvedValueOnce({
        files: 1,
        notInCode: keys,
        openReads: [],
        possiblyUsed: [],
        unread: [],
        unmatchedKeep: [],
      });

      expect(await run("--unused")).toBe(0);

      expect(output.stdout).toContain("\nnot in the code  k129999\n");
    });
  });

  describe("exit code", () => {
    beforeEach(() => write("src/app.ts", `t("home");`));

    it.each([
      ["a key the code does not name", ""],
      ["a possibly used key", "t(`nav.${x}`); t(`h${x}`);"],
      ["a key only the run knows", "t(key);"],
    ])("%s under --strict → 0: it is no finding", async (_, code) => {
      await write("src/app.ts", code);

      expect(await run("--unused", "--strict")).toBe(0);
    });

    // Root reads any file, and Windows has no such mode.
    it.skipIf(process.platform === "win32" || process.getuid?.() === 0).each([
      [[], 0],
      [["--strict"], 1],
      [["--strict", "--no-fail"], 0],
    ])("a file that may not be opened with %j → %i, a warning", async (flags, code) => {
      await write("src/closed.ts", `t("nav.old");`);
      await fs.chmod(join(dir, "src/closed.ts"), 0);

      expect(await run("--unused", ...flags)).toBe(code);

      expect(output.stdout).toContain("code  2 not in the code, 1 unread file  (2 files in .)");
      expect(output.stdout).toMatch(/^unread {2}src\/closed\.ts {2}EACCES/m);
      expect(output.stdout).toContain("incomplete: an unread file may use any key.");
    });
  });

  describe("which files are read", () => {
    /** `nav.old` is written only in this file: it is listed exactly when the file is not read. */
    const isRead = async (path: string, ...args: string[]) => {
      await write("src/app.ts", `t("home"); t("nav.new");`);
      await write(path, `t("nav.old");`);
      await run("--unused", "--format", "json", ...args);
      const { usage } = JSON.parse(output.log[output.log.length - 1]);
      const read = !usage.notInCode.includes("nav.old");
      // A file that cannot be opened, or a second one, would look the same.
      expect(usage.unread).toEqual([]);
      expect(usage.files).toBe(read ? 2 : 1);
      return read;
    };

    it.each([
      "app/page.tsx",
      "pages/index.jsx",
      "server/api/hello.mjs",
      "src/build/route.ts",
      ".vitepress/theme/index.ts",
      "src/app.test.ts",
    ])("%s → read", async (path) => {
      expect(await isRead(path)).toBe(true);
    });

    it.each([
      "node_modules/lib/index.js",
      "packages/ui/node_modules/lib/index.js",
      ".nuxt/app.js",
      "dist/app.js",
      "build/app.js",
      "public/vendor.min.js",
      "src/types/i18n.d.ts",
      "src/data.json",
      "README.md",
    ])("%s → not read", async (path) => {
      expect(await isRead(path)).toBe(false);
    });

    it("the generated declaration under a custom outputPath → not read", async () => {
      await write(".comvirc.json", { outputPath: "src/keys.ts" });

      expect(await isRead("src/keys.ts")).toBe(false);
    });

    it("a generated declaration of another writer → known by its header", async () => {
      await write("src/app.ts", `t("home"); t("nav.new");`);
      await write(
        "src/keys.ts",
        `/**\n * DO NOT EDIT — this file is generated from your translation schema\n */\nexport type K = "nav.old";`,
      );

      expect(await listed()).toEqual(["nav.old"]);
    });

    it.each([
      ["generated/", "src/generated/a.ts", false],
      ["generated", "src/generated/deep/a.ts", false],
      ["/generated", "src/generated/a.ts", true],
      ["*.gen.ts", "src/a.gen.ts", false],
      ["src/**/gen/*.ts", "src/a/b/gen/c.ts", false],
      ["src/*.tsx", "src/a/b.tsx", true],
      ["*.gen.ts\n!keep.gen.ts", "src/keep.gen.ts", true],
      ["# src", "src/a.ts", true],
      ["gen[0-9].ts", "src/gen1.ts", false],
      ["{a,b}.ts", "src/a.ts", true],
      ["[z-a]\n*.gen.ts", "src/a.gen.ts", false],
    ])(".gitignore %j, file %s → read: %s", async (ignore, path, read) => {
      await write(".gitignore", ignore);

      expect(await isRead(path)).toBe(read);
    });

    it("the .gitignore of the repository above and of a folder below → both honoured", async () => {
      await write(".git/HEAD", "");
      await write(".gitignore", "*.gen.ts");
      await write("app/package.json", {});
      await write("app/src/sub/.gitignore", "/local.ts");
      await write("app/src/a.gen.ts", `t("nav.old");`);
      await write("app/src/sub/local.ts", `t("nav.new");`);
      await write("app/src/main.ts", `t("home");`);

      expect(await listed("--src", "app/src")).toEqual(["nav.new", "nav.old"]);
    });

    it("no repository (an archive, a Docker build) → the .gitignore of the project still holds for --src", async () => {
      await write(".gitignore", "*.gen.ts");
      await write("src/a.gen.ts", `t("nav.old");`);
      await write("src/app.ts", `t("home"); t("nav.new");`);

      expect(await listed("--src", "src")).toEqual(["nav.old"]);
    });

    it.each(["src/generated", "src/generated/*.ts", "src/generated/old.ts"])(
      "--src %s in a folder --exclude names → left out",
      async (src) => {
        await write("src/generated/old.ts", `t("nav.old");`);

        expect(await run("--unused", "--src", src, "--exclude", "src/generated/")).toBe(4);

        expect(output.stderr).toContain(`no source files in ${src}`);
      },
    );

    it("a linked folder → read, a link to a parent is no loop", async () => {
      await write("src/app.ts", `t("home"); t("nav.new");`);
      const shared = await makeTempDir("comvi-shared");
      await fs.writeFile(join(shared, "a.ts"), `t("nav.old");`);
      await fs.symlink(shared, join(dir, "src/shared"), "junction");
      await fs.symlink(dir, join(dir, "src/loop"), "junction");

      expect(await listed()).toEqual([]);
    });

    it("a folder with two names, a file --exclude leaves out under one → read under the other", async () => {
      await write("src/app.ts", `t("home"); t("nav.new");`);
      await write("src/z-real/live.ts", `t("nav.old");`);
      await fs.symlink(join(dir, "src/z-real"), join(dir, "src/a-link"), "junction");

      expect(await listed("--exclude", "src/a-link/live.ts")).toEqual([]);
    });

    it("a folder with two names, a glob that matches one → its files are read", async () => {
      await write("src/z-real/live.ts", `t("nav.old");`);
      await fs.symlink(join(dir, "src/z-real"), join(dir, "src/a-link"), "junction");

      const files = await listSourceFiles({
        src: ["src/z*/*.ts"],
        exclude: [],
        base: dir,
        skip: [],
      });

      expect(files).toEqual([join(dir, "src/z-real/live.ts")]);
    });

    it("two links to the next folder in each of ten → every folder is read once", async () => {
      for (let i = 0; i < 10; i++) {
        await fs.mkdir(join(dir, `chain/${i}`), { recursive: true });
        for (const name of ["a", "b"])
          await fs.symlink(
            join(dir, `chain/${i + 1}`),
            join(dir, `chain/${i}/${name}`),
            "junction",
          );
      }
      await write("chain/10/live.ts", `t("nav.old");`);
      const readdir = vi.spyOn(fs, "readdir");

      const files = await listSourceFiles({ src: ["chain/0"], exclude: [], base: dir, skip: [] });

      expect(files).toHaveLength(1);
      expect(readdir).toHaveBeenCalledTimes(11);
    });

    it("a link that may not be followed → exit 4, not a list without its file", async () => {
      await write("src/app.ts", `t("home");`);
      await fs.symlink(join(dir, "locked/live.ts"), join(dir, "src/link.ts"));
      const { stat } = fs;
      vi.spyOn(fs, "stat").mockImplementation((async (path: string) => {
        if (path.endsWith("link.ts"))
          throw Object.assign(new Error("EACCES: permission denied, stat"), { code: "EACCES" });
        return stat(path);
      }) as typeof fs.stat);

      expect(await run("--unused", "--src", "src")).toBe(4);

      expect(output.stderr).toContain("EACCES");
    });

    it.each(["ignored.png", "node_modules"])(
      "%s, left out, is a link that may not be followed → the rest is read",
      async (name) => {
        await write("src/app.ts", `t("home"); t("nav.new"); t("nav.old");`);
        await fs.symlink(join(dir, "locked"), join(dir, "src", name));
        const { stat } = fs;
        vi.spyOn(fs, "stat").mockImplementation((async (path: string) => {
          if (path.endsWith(name))
            throw Object.assign(new Error("EACCES: permission denied, stat"), { code: "EACCES" });
          return stat(path);
        }) as typeof fs.stat);

        expect(await listed("--src", "src", "--exclude", "src/ignored.png")).toEqual([]);
      },
    );

    it("folders that link to each other, a file left out under one name → read under the other", async () => {
      await write("linked/main.ts", "");
      await write("linked/a-dir/live.ts", `t("nav.old");`);
      await fs.mkdir(join(dir, "linked/z-dir"));
      await fs.symlink(join(dir, "linked/z-dir"), join(dir, "linked/a-dir/b"), "junction");
      await fs.symlink(join(dir, "linked/a-dir"), join(dir, "linked/z-dir/a"), "junction");

      const files = await listSourceFiles({
        src: ["linked"],
        exclude: ["linked/a-dir/live.ts"],
        base: dir,
        skip: [],
      });

      expect(files).toEqual([join(dir, "linked/main.ts"), join(dir, "linked/z-dir/a/live.ts")]);
    });

    it("a link to nothing → left out", async () => {
      await write("src/app.ts", `t("home"); t("nav.new"); t("nav.old");`);
      await fs.symlink(join(dir, "gone.ts"), join(dir, "src/link.ts"));

      expect(await listed("--src", "src")).toEqual([]);
    });

    it("a folder with two names → its files are read once", async () => {
      await write("src/shared/z-real/live.ts", `t("nav.old");`);
      await fs.symlink(join(dir, "src/shared/z-real"), join(dir, "src/shared/a-link"), "junction");

      const files = await listSourceFiles({
        src: ["src/shared"],
        exclude: [],
        base: dir,
        skip: [],
      });

      expect(files).toEqual([join(dir, "src/shared/a-link/live.ts")]);
    });

    it.each([
      ["src/keys.d.ts", []],
      ["src/app.ts", ["--exclude", "src/app.ts"]],
      ["src/app.ts", ["--exclude", "*.ts"]],
    ])("a file named by --src %s with %j → no source file, exit 4", async (file, args) => {
      await write("src/keys.d.ts", `t("nav.old");`);

      expect(await run("--unused", "--src", file, ...args)).toBe(4);

      expect(output.stderr).toContain(`no source files in ${file}`);
    });

    it.each([
      [["--src", "src"], ["nav.old"]],
      [["--src", "src,other"], []],
      [["--src", "src/app.ts"], ["nav.old"]],
      [["--src", "{src,other}/*.ts"], []],
      [["--src", "{src,{none,other}}/*.ts"], []],
      [["--src", "{src,{none,{gone,other}}}/*.ts,src"], []],
      [["--src", "**/*.ts", "--exclude", "other"], ["nav.old"]],
      [["--exclude", "*.{old,test}.ts"], ["nav.old"]],
    ])("%j → listed: %j", async (args, expected) => {
      await write("src/app.ts", `t("home"); t("nav.new");`);
      await write("other/b.old.ts", `t("nav.old");`);

      expect(await listed(...args)).toEqual(expected);
    });
  });

  describe("settings in .comvirc.json", () => {
    it("check.unused, src, exclude and keep → as the flags, relative to the file", async () => {
      await write(".comvirc.json", {
        check: {
          unused: true,
          strict: true,
          src: ["src"],
          exclude: ["*.test.ts"],
          keep: ["nav.*"],
        },
      });
      await write("src/app.ts", "");
      await write("src/app.test.ts", `t("home");`);
      vi.spyOn(process, "cwd").mockReturnValue(join(dir, "src"));

      expect(await run()).toBe(0);

      expect(output.stdout).toContain("code  1 not in the code  (1 file in src)");
      expect(output.stdout).toContain("not in the code  home");
    });

    it("a flag → replaces the list of the file", async () => {
      await write(".comvirc.json", { check: { keep: ["home", "nav.*"] } });
      await write("src/app.ts", "");

      expect(await listed("--keep", "nav.*")).toEqual(["home"]);
    });

    it.each([
      [{ unused: "yes" }, `"check.unused" must be a boolean`],
      [{ src: "src" }, `"check.src" must be an array of strings`],
      [{ keep: [] }, `"check.keep" is an empty list — remove the field`],
      [{ exclude: [1] }, `"check.exclude" must contain only strings`],
    ])("%j → exit 4", async (check, message) => {
      await write(".comvirc.json", { check });

      expect(await run()).toBe(4);

      expect(output.stderr).toContain(message);
    });
  });

  it("a keep pattern that matches no key → a note on stderr", async () => {
    await run("--unused", "--keep", "home,gone.*");

    expect(output.stderr).toContain(`keep pattern "gone.*" matches no key`);
    expect(output.stderr).not.toContain(`"home"`);
  });

  it("a keep pattern of the config with a terminal control sequence → escaped in the note", async () => {
    await write(".comvirc.json", { check: { unused: true, keep: ["\u001b[2J"] } });

    await run();

    expect(output.stderr).toContain(`keep pattern "\\u001b[2J" matches no key`);
    expect(output.stderr + progress.join("")).not.toContain("\u001b");
  });

  describe("invalid input → exit 4, never a list of keys", () => {
    it.each([
      [["--unused", "--src", "scr"], "the source path scr does not exist"],
      [["--unused", "--src", "src/locales"], "no source files in src/locales"],
      [["--unused", "--src", "src,docs"], "the source path docs does not exist"],
      [["--unused", "--src", "src/*.vue"], "no source files in src/*.vue"],
      [["--unused", "--src", "gone/*.ts"], "the source path gone/*.ts matches no file"],
      [["--unused", "--src", "package.json"], "package.json is not a source file check reads"],
      [["--unused", "--exclude", "src"], "no source files in ."],
      [["--unused", "--keep", ""], "--keep was given an empty value"],
      [["--unused", "--src", "src/[z-a].ts"], '"src/[z-a].ts" is not a valid pattern'],
      [["--unused", "--exclude", "[z-a].ts"], '"[z-a].ts" is not a valid pattern'],
      [["--src", "src"], "--src is an option of --unused: add --unused"],
      [["--keep", "home"], "--keep is an option of --unused: add --unused"],
    ])("%j", async (args, message) => {
      expect(await run(...args)).toBe(4);

      expect(output.stderr).toContain(message);
      expect(output.stdout).toBe("");
    });
  });

  // Root reads any file, and Windows has no such mode.
  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "no file that can be opened → exit 4, never every key listed",
    async () => {
      await fs.chmod(join(dir, "src/app.ts"), 0);

      expect(await run("--unused")).toBe(4);

      expect(output.stderr).toContain("no source file can be read: src/app.ts: EACCES");
      expect(output.stdout).toBe("");
    },
  );

  it("only generated declarations to read → exit 4, never every key listed", async () => {
    await write("src/app.ts", "/** this file is generated from your translation schema */");

    expect(await run("--unused")).toBe(4);

    expect(output.stderr).toContain("the source files are all generated declarations");
    expect(output.stdout).toBe("");
  });

  it("an unexpected failure of the scan → exit 4, not the 1 of findings", async () => {
    vi.mocked(findKeyUsage).mockRejectedValueOnce(new TypeError("boom"));

    expect(await run("--unused")).toBe(4);

    expect(output.stderr).toContain("boom");
  });

  it("--ns → judges the keys of that namespace alone", async () => {
    await write("src/locales/shop/en.json", { buy: "Buy" });
    await write("src/locales/shop/de.json", { buy: "Kaufen" });
    await write("src/app.ts", "");

    expect(await listed("--ns", "shop")).toEqual(["shop:buy"]);
  });
});
