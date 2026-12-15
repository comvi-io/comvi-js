// The quick-start project gets exactly the packages the page installs: one package per
// framework (lot 0a, COM-220), so nothing injects `@comvi/core` beside the binding. Every
// `@comvi/*` still resolves to a local tarball, through the overrides.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { prepareProject } from "./run.mjs";
import { UPSTREAM_PINS } from "../examples-verify.mjs";

test("a page that installs one binding → one @comvi dependency, every @comvi overridden", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docs-quickstart-"));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "app" }));
  const packages = ["@comvi/core", "@comvi/react"].map((name) => {
    const pkg = { name, version: "0.8.0", dir: path.join(dir, name) };
    fs.mkdirSync(pkg.dir, { recursive: true });
    fs.writeFileSync(path.join(pkg.dir, `${name.slice(1).replace("/", "-")}-0.8.0.tgz`), "");
    return pkg;
  });
  const plan = { files: new Map(), installs: ["@comvi/react"], extraDevDeps: {} };
  const declared = prepareProject(dir, "react", plan, packages, null);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  assert.deepEqual(declared, ["@comvi/react"]);
  assert.deepEqual(Object.keys(manifest.pnpm.overrides).sort(), [
    "@comvi/core",
    "@comvi/react",
    ...Object.keys(UPSTREAM_PINS),
  ]);
  fs.rmSync(dir, { recursive: true });
});
