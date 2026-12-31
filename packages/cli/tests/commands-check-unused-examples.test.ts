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

const apps = readdirSync(EXAMPLES).filter((name) =>
  existsSync(join(EXAMPLES, name, "package.json")),
);

describe("comvi check --unused over examples/*", () => {
  it("every framework has an example", () => {
    expect(apps).toEqual(
      expect.arrayContaining(["next", "nuxt", "react", "solid", "svelte", "sveltekit", "vue"]),
    );
  });

  it.each(apps)("%s → every file is read, and no unused key is written in it", async (app) => {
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
    const code = await codeOf(join(EXAMPLES, app));
    const written = (usage.unused as string[]).filter((key) =>
      [`"`, "'", "`"].some((quote) => code.includes(quote + key.replace(/^.*:/, "") + quote)),
    );
    expect(written).toEqual([]);
  });
});
