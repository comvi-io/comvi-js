import { existsSync, promises as fs, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { createCheckCommand } from "../src/commands/check";
import { captureConsole, stubProcessExit } from "./helpers";

/** `comvi check --unused` over the example of every framework this repository ships. */

const EXAMPLES = resolve(dirname(fileURLToPath(import.meta.url)), "../../../examples");
const SKIPPED = /^(?:node_modules|dist|build|locales|\..*)$/;

/** All the code of an app in one text, comments and all. */
async function codeOf(folder: string): Promise<string> {
  const entries = await fs.readdir(folder, { withFileTypes: true });
  const texts = entries
    .filter(({ name }) => !SKIPPED.test(name))
    .map((entry) => {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) return codeOf(path);
      return /\.(?:[cm]?[jt]sx?|vue|svelte|html)$/.test(entry.name)
        ? fs.readFile(path, "utf-8")
        : "";
    });
  return (await Promise.all(texts)).join("\n");
}

const NOT_FOUND = ["page.not_found.body", "page.not_found.title"];
const DEMOS = ["demo.switcher.body", "demo.switcher.title", "demo.typed.body", "demo.typed.title"];
const ABOUT = ["nav.about", "page.features.title"];
/** The full-stack examples show a small part of the catalog all examples share. */
const FULL_STACK = [
  "account:profile.devices",
  "account:profile.only_en",
  "account:profile.signed_in",
  "app.loading",
  "demo.errors.body",
  "demo.errors.count",
  "demo.errors.title",
  "demo.fallback.body",
  "demo.fallback.title",
  "demo.footer.docs",
  "demo.footer.install",
  "demo.footer.source",
  "demo.formality.body",
  "demo.formality.formal",
  "demo.formality.informal",
  "demo.formality.message",
  "demo.formality.title",
  "demo.formatting.body",
  "demo.formatting.price",
  "demo.formatting.title",
  "demo.interpolation.body",
  "demo.interpolation.label",
  "demo.interpolation.title",
  "demo.intro",
  "demo.lazy.body",
  "demo.lazy.namespaces",
  "demo.lazy.title",
  "demo.missing.body",
  "demo.missing.title",
  "demo.navigation.body",
  "demo.navigation.cta",
  "demo.navigation.title",
  "demo.options.body",
  "demo.options.inOwn",
  "demo.options.name",
  "demo.options.title",
  "demo.ordinal.body",
  "demo.ordinal.message",
  "demo.ordinal.title",
  "demo.plural.body",
  "demo.plural.title",
  "demo.rtl.body",
  "demo.select.body",
  "demo.select.female",
  "demo.select.male",
  "demo.select.message",
  "demo.select.other",
  "demo.select.title",
  "demo.start.back",
  "demo.start.cta",
  "demo.start.intro",
  "demo.switcher.body",
  "demo.switcher.title",
  "demo.tags.body",
  "demo.tags.title",
  "demo.typed.body",
  "demo.typed.title",
  "loader.fetched",
  "page.features.title",
  "page.not_found.body",
  "stats.summary",
];
/** The whole `notInCode` list of each example: a key the code starts to use leaves it. */
const LISTED: Record<string, string[]> = {
  next: ["app.load_failed", "app.retry", ...DEMOS],
  nuxt: [...DEMOS, ...NOT_FOUND],
  react: [...ABOUT, ...NOT_FOUND],
  solid: [...DEMOS, ...ABOUT, ...NOT_FOUND],
  solidstart: FULL_STACK,
  svelte: [...DEMOS, ...ABOUT, ...NOT_FOUND],
  sveltekit: FULL_STACK,
  vanilla: [...ABOUT, ...NOT_FOUND],
  vue: [...ABOUT, ...NOT_FOUND],
};

const apps = readdirSync(EXAMPLES).filter((name) =>
  existsSync(join(EXAMPLES, name, "package.json")),
);

describe("comvi check --unused over examples/*", () => {
  it("every example has its list", () => {
    expect(apps.sort()).toEqual(Object.keys(LISTED));
  });

  it.each(apps)(
    "%s → every file is read, and the listed keys are the ones written nowhere in it",
    async (app) => {
      const own = join(EXAMPLES, app, "src/locales");
      const output = captureConsole();
      vi.spyOn(process, "cwd").mockReturnValue(join(EXAMPLES, app));
      vi.spyOn(process.stderr, "write").mockReturnValue(true);
      stubProcessExit();

      const run = createCheckCommand().parseAsync(
        [
          ...["--unused", "--no-fail", "--format", "json"],
          ...["--path", existsSync(own) ? own : join(EXAMPLES, "locales")],
        ],
        { from: "user" },
      );
      await expect(run).rejects.toMatchObject({ exitCode: 0 });

      const { usage } = JSON.parse(output.stdout);
      expect(usage.unread).toEqual([]);
      expect(usage.files).toBeGreaterThan(5);
      expect(usage.notInCode).toEqual(LISTED[app]);
      const code = await codeOf(join(EXAMPLES, app));
      const written = (usage.notInCode as string[]).filter((key) =>
        [`"`, "'", "`"].some((quote) => code.includes(quote + key.replace(/^.*:/, "") + quote)),
      );
      expect(written).toEqual([]);
    },
  );
});
