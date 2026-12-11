import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCAFFOLD, planSetup, setupSection } from "./plan.mjs";

const README = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../packages/next/README.md",
);
const readme = (file = README) => fs.readFileSync(file, "utf8");

test("the README's Setup builds a whole app: the scaffold's root files go, every file it needs is written", () => {
  const plan = planSetup(readme());
  assert.deepEqual(plan.removes, ["src/app/layout.tsx", "src/app/page.tsx"]);
  for (const rel of plan.removes) assert.ok(SCAFFOLD[rel], `${rel} is a scaffold file`);
  for (const rel of [
    "src/i18n/routing.ts",
    "src/i18n/server.ts",
    "src/app/[locale]/layout.tsx",
    "src/app/[locale]/page.tsx",
    "src/locales/en.json",
    "src/locales/uk.json",
    "src/proxy.ts",
  ])
    assert.ok(plan.files[rel], `${rel} is written by the Setup`);
  assert.equal(plan.files["src/middleware.ts"], undefined, "the Next 15 file is not built on 16");
});

test("the first proxy file has the matcher, and the layout prerenders every locale (R2c B2, R5 F-NEXT-1)", () => {
  const { files } = planSetup(readme());
  assert.match(files["src/proxy.ts"], /export const config = \{ matcher: \[/);
  assert.match(files["src/app/[locale]/layout.tsx"], /export function generateStaticParams\(\)/);
});

test("the scaffold is create-next-app 16's default: cacheComponents on", () => {
  assert.match(SCAFFOLD["next.config.ts"], /cacheComponents: true/);
});

test("a Terminal line the gate cannot run fails the plan (no unexecuted instruction)", () => {
  const planted = readme().replace(
    "rm src/app/layout.tsx",
    "mv src/app/layout.tsx elsewhere\nrm src/app/layout.tsx",
  );
  assert.throws(() => planSetup(planted), /does not know how to run: mv src/);
});

test("the section ends at the next heading", () => {
  assert.ok(!setupSection(readme()).includes("## Catch a wrong key before the app runs"));
});
