/**
 * Every 0.8 name the migration guide's Nuxt section sends an app to exists: a `useX()` is one of
 * the module's auto-imports, and every type in the types row is exported from `@comvi/nuxt`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const read = (f: string) => readFileSync(join(__dirname, f), "utf8");
const migration = read("../../../MIGRATION.md");
const section = migration.slice(
  migration.indexOf("## @comvi/nuxt"),
  migration.indexOf("\n## ", migration.indexOf("## @comvi/nuxt") + 5),
);
const module = read("../src/module.ts");
const autoImports = new Set([...module.matchAll(/\{ name: "(\w+)", from:/g)].map((m) => m[1]));
/** The 0.8 column of each table row of the section. */
const now = section
  .split("\n")
  .filter((l) => l.startsWith("| ") && !/^\| -/.test(l))
  .map((l) => l.split("|")[2] ?? "");

it("each useX() the guide names in the 0.8 column is an auto-import", () => {
  const named = now.flatMap((c) => [...c.matchAll(/`(use\w+)\(/g)].map((m) => m[1]!));
  expect(named.length).toBeGreaterThan(0);
  expect(named.filter((n) => !autoImports.has(n))).toEqual([]);
});

it("each type of the types row is exported from @comvi/nuxt", () => {
  const row = section.split("\n").find((l) => l.startsWith("| types `NuxtI18nSetup`"))!;
  const types = [...row.split("|")[2]!.matchAll(/`(\w+)`/g)].map((m) => m[1]!);
  expect(types.length).toBeGreaterThan(0);
  const exported = (name: string) =>
    // the name as exported: `X as Name` exports Name, not X
    new RegExp(`export type \\{[^}]*\\b${name}\\b(?!\\s+as\\b)[^}]*\\}`).test(module);
  expect(types.filter((t) => !exported(t))).toEqual([]);
});
