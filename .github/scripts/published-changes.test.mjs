/**
 * The changeset guard's view of a diff (published-changes.mjs): which changed
 * files reach a published artifact. A manifest change that touches only
 * devDependencies is the one exemption.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  changesetChanges,
  consumesChangesets,
  onlyDevDependenciesChanged,
  onlyReleaseVersionChanged,
  parseNameStatus,
  publishedChanges,
  publishedPath,
  releasedFiles,
} from "./published-changes.mjs";

const SCRIPT = fileURLToPath(new URL("./published-changes.mjs", import.meta.url));

const BASE = {
  name: "@comvi/cli",
  version: "0.7.0",
  exports: { ".": "./dist/index.js" },
  dependencies: { commander: "^14.0.0" },
  peerDependencies: { vite: "^8.0.0" },
  devDependencies: { vitest: "^4.1.0" },
};

const json = (manifest) => `${JSON.stringify(manifest, null, 2)}\n`;

test("onlyDevDependenciesChanged: a devDependencies bump → true", () => {
  const head = { ...BASE, devDependencies: { vitest: "^4.2.0" } };

  assert.equal(onlyDevDependenciesChanged(json(BASE), json(head)), true);
});

test("onlyDevDependenciesChanged: devDependencies added where there were none → true", () => {
  const withoutDev = { ...BASE };
  delete withoutDev.devDependencies;

  assert.equal(onlyDevDependenciesChanged(json(withoutDev), json(BASE)), true);
});

for (const [field, value] of [
  ["dependencies", { commander: "^15.0.0" }],
  ["peerDependencies", { vite: "^9.0.0" }],
  ["optionalDependencies", { fsevents: "^2.3.0" }],
  ["exports", { ".": "./dist/cli.js" }],
  ["version", "0.7.1"],
]) {
  test(`onlyDevDependenciesChanged: ${field} changes alongside devDependencies → false`, () => {
    const head = { ...BASE, [field]: value, devDependencies: { vitest: "^4.2.0" } };

    assert.equal(onlyDevDependenciesChanged(json(BASE), json(head)), false);
  });
}

test("onlyDevDependenciesChanged: an added manifest → false", () => {
  assert.equal(onlyDevDependenciesChanged(null, json(BASE)), false);
});

test("onlyDevDependenciesChanged: a deleted manifest → false", () => {
  assert.equal(onlyDevDependenciesChanged(json(BASE), null), false);
});

test("onlyDevDependenciesChanged: a manifest that does not parse → false", () => {
  assert.equal(onlyDevDependenciesChanged(json(BASE), "{ not json"), false);
});

test("publishedChanges: src and runtime manifest changes count, devDependencies-only and non-surface files do not", () => {
  const texts = {
    base: {
      "packages/cli/package.json": json(BASE),
      "packages/core/package.json": json(BASE),
    },
    head: {
      "packages/cli/package.json": json({ ...BASE, devDependencies: { vitest: "^4.2.0" } }),
      "packages/core/package.json": json({ ...BASE, dependencies: { commander: "^15.0.0" } }),
    },
  };
  const files = [
    "packages/cli/package.json",
    "packages/core/package.json",
    "packages/core/src/index.ts",
    "packages/core/tests/a.test.ts",
    "pnpm-lock.yaml",
  ];

  const result = publishedChanges(files, (side, file) => texts[side][file] ?? null);

  assert.deepEqual(result, ["packages/core/package.json", "packages/core/src/index.ts"]);
});

test("onlyDevDependenciesChanged: reordered `exports` conditions → false (Node resolves them in order)", () => {
  const base = {
    ...BASE,
    exports: { ".": { import: "./dist/index.js", default: "./dist/index.cjs" } },
  };
  const head = {
    ...BASE,
    exports: { ".": { default: "./dist/index.cjs", import: "./dist/index.js" } },
  };

  assert.equal(onlyDevDependenciesChanged(json(base), json(head)), false);
});

test("onlyDevDependenciesChanged: reordered `imports` conditions → false", () => {
  const base = { ...BASE, imports: { "#env": { node: "./env-node.js", default: "./env.js" } } };
  const head = { ...BASE, imports: { "#env": { default: "./env.js", node: "./env-node.js" } } };

  assert.equal(onlyDevDependenciesChanged(json(base), json(head)), false);
});

test("onlyDevDependenciesChanged: whitespace-only reformat → true", () => {
  assert.equal(onlyDevDependenciesChanged(json(BASE), JSON.stringify(BASE)), true);
});

/** Fixture manifests: two published packages with `files`, one private package without. */
const CORE = {
  name: "@comvi/core",
  version: "0.7.0",
  files: ["dist", "LICENSE"],
  scripts: { build: "vite build && node ../../tooling/qualify.mjs dist" },
  devDependencies: { vitest: "^4.1.0" },
};
const CLI = {
  name: "@comvi/cli",
  version: "0.7.0",
  files: ["dist", "bin", "LICENSE"],
  bin: { comvi: "./bin/comvi.js" },
  scripts: { build: "vite build" },
};
const TYPEGEN = { name: "@comvi/typegen", private: true, scripts: { build: "vite build" } };

/**
 * The CLI against a real repository: a base commit, then `change(dir)` on a
 * branch. Returns the exit status and output of `node published-changes.mjs <baseRef>`.
 */
function guardAfter(change, baseRef = "main", setupBase = () => {}, extraArgs = []) {
  const dir = mkdtempSync(path.join(tmpdir(), "comvi-guard-"));
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: dir,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "t",
        GIT_AUTHOR_EMAIL: "t@t",
        GIT_COMMITTER_NAME: "t",
        GIT_COMMITTER_EMAIL: "t@t",
      },
    });
  const write = (file, text) => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
  };
  try {
    git("init", "-q", "-b", "main");
    write("packages/core/package.json", json(CORE));
    write("packages/core/src/x.ts", "export const x = 1;\n");
    write("packages/core/vite.config.ts", "export default {};\n");
    write("packages/core/tests/x.test.ts", "// test\n");
    write("packages/core/README.md", "# core\n");
    write("packages/cli/package.json", json(CLI));
    write("packages/cli/bin/comvi.js", "#!/usr/bin/env node\n");
    write("packages/cli/src/index.ts", "export {};\n");
    write("packages/typegen/package.json", json(TYPEGEN));
    write("packages/typegen/lib/emit.ts", "export {};\n");
    write("packages/typegen/tests/emit.test.ts", "// test\n");
    write("tooling/qualify.mjs", "// qualify\n");
    write("tooling/unrelated.mjs", "// unrelated\n");
    write(".changeset/README.md", "# Changesets\n");
    write(".changeset/old-entry.md", '---\n"@comvi/core": patch\n---\n\nOld.\n');
    setupBase({ dir, git, write });
    git("add", "-A");
    git("commit", "-qm", "base");
    git("checkout", "-qb", "topic");
    change({ dir, git, write });
    git("add", "-A");
    git("commit", "-qm", "change");
    const result = spawnSync(process.execPath, [SCRIPT, baseRef, ...extraArgs], {
      cwd: dir,
      encoding: "utf8",
    });
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("CLI: a source file moved out of src/ without a changeset → fails, naming the removed path", () => {
  const result = guardAfter(({ dir, git }) => {
    mkdirSync(path.join(dir, "packages/core/tests"), { recursive: true });
    git("mv", "packages/core/src/x.ts", "packages/core/tests/x.ts");
  });

  assert.equal(result.status, 1);
  assert.match(result.output, /packages\/core\/src\/x\.ts/);
});

test("CLI: a non-ASCII source path without a changeset → fails, naming it unquoted", () => {
  const result = guardAfter(({ write }) => write("packages/core/src/é.ts", "export {};\n"));

  assert.equal(result.status, 1);
  assert.match(result.output, /packages\/core\/src\/é\.ts/);
});

test("CLI: a source change whose only changeset edit is a deletion → fails", () => {
  const result = guardAfter(({ git, write }) => {
    write("packages/core/src/x.ts", "export const x = 2;\n");
    git("rm", "-q", ".changeset/old-entry.md");
  });

  assert.equal(result.status, 1);
});

test("CLI: a source change with only .changeset/README.md edited → fails", () => {
  const result = guardAfter(({ write }) => {
    write("packages/core/src/x.ts", "export const x = 2;\n");
    write(".changeset/README.md", "# Changesets, edited\n");
  });

  assert.equal(result.status, 1);
});

test("CLI: a source change with an added changeset → passes", () => {
  const result = guardAfter(({ write }) => {
    write("packages/core/src/x.ts", "export const x = 2;\n");
    write(".changeset/new-entry.md", '---\n"@comvi/core": patch\n---\n\nNew.\n');
  });

  assert.equal(result.status, 0);
});

test("CLI: a source change with an edited existing changeset → passes", () => {
  const result = guardAfter(({ write }) => {
    write("packages/core/src/x.ts", "export const x = 2;\n");
    write(".changeset/old-entry.md", '---\n"@comvi/core": patch\n---\n\nOld, reworded.\n');
  });

  assert.equal(result.status, 0);
});

test("CLI: a devDependencies-only manifest change without a changeset → passes", () => {
  const result = guardAfter(({ write }) =>
    write("packages/core/package.json", json({ ...CORE, devDependencies: { vitest: "^4.2.0" } })),
  );

  assert.equal(result.status, 0);
});

test("CLI: a base ref that does not exist → fails", () => {
  const result = guardAfter(
    ({ write }) => write("packages/core/src/x.ts", "export const x = 2;\n"),
    "no-such-branch",
  );

  assert.notEqual(result.status, 0);
});

test("parseNameStatus: NUL-separated status/path pairs, non-ASCII paths as they are", () => {
  const output = "M\0packages/core/src/é.ts\0D\0.changeset/old.md\0";

  assert.deepEqual(parseNameStatus(output), [
    { status: "M", path: "packages/core/src/é.ts" },
    { status: "D", path: ".changeset/old.md" },
  ]);
});

test("parseNameStatus: an odd number of fields → throws", () => {
  assert.throws(() => parseNameStatus("M\0a\0D\0"), /unexpected/);
});

test("changesetChanges: added and modified changesets count; deleted, README and nested do not", () => {
  const entries = [
    { status: "A", path: ".changeset/new.md" },
    { status: "M", path: ".changeset/edited.md" },
    { status: "D", path: ".changeset/gone.md" },
    { status: "M", path: ".changeset/README.md" },
    { status: "A", path: ".changeset/sub/x.md" },
    { status: "M", path: ".changeset/config.json" },
  ];

  assert.deepEqual(changesetChanges(entries), [".changeset/new.md", ".changeset/edited.md"]);
});

const VALID_CHANGESET = '---\n"@comvi/core": patch\n---\n\nNew.\n';

for (const [name, file] of [
  ["a `bin` file listed in `files`", "packages/cli/bin/comvi.js"],
  ["a build config", "packages/core/vite.config.ts"],
  ["a tooling script the build script runs", "tooling/qualify.mjs"],
  [
    "an inlined private package's non-test file (no `files`: everything counts)",
    "packages/typegen/lib/emit.ts",
  ],
]) {
  test(`CLI: ${name} changed without a changeset → fails`, () => {
    const result = guardAfter(({ write }) => write(file, "// changed\n"), "main", withInliners);

    assert.equal(result.status, 1);
    assert.match(result.output, new RegExp(file.replace(/[.]/g, "\\.")));
  });
}

for (const [name, file] of [
  ["a test file", "packages/core/tests/x.test.ts"],
  ["a README", "packages/core/README.md"],
  ["a private package's test", "packages/typegen/tests/emit.test.ts"],
  ["a tooling script no build runs", "tooling/unrelated.mjs"],
]) {
  test(`CLI: ${name} changed without a changeset → passes`, () => {
    const result = guardAfter(({ write }) => write(file, "// changed\n"));

    assert.equal(result.status, 0);
  });
}

test("CLI: a source change whose only changeset is empty → fails", () => {
  const result = guardAfter(({ write }) => {
    write("packages/core/src/x.ts", "export const x = 2;\n");
    write(".changeset/new-entry.md", "");
  });

  assert.equal(result.status, 1);
});

test("CLI: a source change whose only changeset has frontmatter but no summary → fails", () => {
  const result = guardAfter(({ write }) => {
    write("packages/core/src/x.ts", "export const x = 2;\n");
    write(".changeset/new-entry.md", '---\n"@comvi/core": patch\n---\n');
  });

  assert.equal(result.status, 1);
});

test("CLI: a source change with a valid changeset next to an invalid one → passes", () => {
  const result = guardAfter(({ write }) => {
    write("packages/core/src/x.ts", "export const x = 2;\n");
    write(".changeset/broken.md", "");
    write(".changeset/new-entry.md", VALID_CHANGESET);
  });

  assert.equal(result.status, 0);
});

test("publishedPath: a `files` glob it does not expand → everything but tests and docs counts", () => {
  assert.equal(publishedPath("lib/x.js", { files: ["dist/*.js"] }), true);
});

test("publishedPath: a test tsconfig → not published", () => {
  assert.equal(publishedPath("tsconfig.tests.json", { files: ["dist"] }), false);
});

test("publishedPath: the build tsconfig → published", () => {
  assert.equal(publishedPath("tsconfig.json", { files: ["dist"] }), true);
});

test("ci.yml: the guard step passes the base ref through env, never interpolated into the shell", () => {
  const workflow = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");
  const step = workflow
    .split("- name: Verify changeset for published package changes")[1]
    .split("- name:")[0];
  const run = step.slice(step.indexOf("run:"));

  assert.match(step, /env:\n\s+BASE_REF: \$\{\{ github\.base_ref \}\}/);
  assert.doesNotMatch(run, /\$\{\{/);
});

test("onlyReleaseVersionChanged: version, devDependencies and @comvi/* ranges → true", () => {
  const base = { ...BASE, peerDependencies: { "@comvi/core": "^0.7.0", vite: "^8.0.0" } };
  const head = {
    ...base,
    version: "0.8.0",
    peerDependencies: { "@comvi/core": "^0.8.0", vite: "^8.0.0" },
    devDependencies: { vitest: "^5.0.0" },
  };

  assert.equal(onlyReleaseVersionChanged(json(base), json(head)), true);
});

test("onlyReleaseVersionChanged: the @comvi/* range in each dependency field → true", () => {
  for (const field of ["dependencies", "peerDependencies", "optionalDependencies"]) {
    const base = { ...BASE, [field]: { "@comvi/core": "^0.7.0" } };
    const head = { ...base, version: "0.8.0", [field]: { "@comvi/core": "^0.8.0" } };
    assert.equal(onlyReleaseVersionChanged(json(base), json(head)), true, field);
  }
});

test("onlyReleaseVersionChanged: anything but a plain @comvi/* range swap → false", () => {
  const withCore = { ...BASE, dependencies: { ...BASE.dependencies, "@comvi/core": "^0.7.0" } };
  const dep = (value) => ({
    ...withCore,
    version: "0.7.1",
    dependencies: { ...BASE.dependencies, "@comvi/core": value },
  });
  const cases = [
    [BASE, { ...BASE, version: "0.7.1", dependencies: { commander: "^15.0.0" } }],
    [
      BASE,
      {
        ...BASE,
        version: "0.7.1",
        dependencies: { ...BASE.dependencies, "@comvi/core": "^0.7.1" },
      },
    ],
    [withCore, { ...withCore, version: "0.7.1", dependencies: { ...BASE.dependencies } }],
    [BASE, { ...BASE, version: "0.7.1", exports: { ".": "./dist/other.js" } }],
    [withCore, dep("npm:other@1.0.0")],
    [withCore, dep("https://example.com/core.tgz")],
    [withCore, dep("latest")],
    [withCore, dep(null)],
    [withCore, dep(["^0.7.1"])],
    [withCore, dep({ version: "^0.7.1" })],
    [
      { ...withCore, dependencies: { ...BASE.dependencies, "@comvi/core": "workspace:*" } },
      dep("^0.7.1"),
    ],
  ];
  for (const [base, head] of cases) {
    assert.equal(onlyReleaseVersionChanged(json(base), json(head)), false, JSON.stringify(head));
  }
  const { version, ...unversioned } = BASE;
  assert.equal(
    onlyReleaseVersionChanged(json(BASE), json(unversioned)),
    false,
    `removed ${version}`,
  );
  assert.equal(onlyReleaseVersionChanged(json(unversioned), json(BASE)), false);
  assert.equal(onlyReleaseVersionChanged(null, json(BASE)), false);
  assert.equal(onlyReleaseVersionChanged(json(BASE), "{ not json"), false);
});

test("consumesChangesets: deleted changesets and none added → true; any added or edited → false", () => {
  const deleted = { status: "D", path: ".changeset/old-entry.md" };
  assert.equal(consumesChangesets([deleted]), true);
  for (const status of ["A", "M", "T"]) {
    assert.equal(
      consumesChangesets([deleted, { status, path: ".changeset/other.md" }]),
      false,
      status,
    );
  }
  assert.equal(consumesChangesets([{ status: "D", path: ".changeset/README.md" }]), false);
  assert.equal(consumesChangesets([{ status: "M", path: "packages/core/src/x.ts" }]), false);
});

test("CLI: a release version commit (changesets consumed, versions moved) → passes", () => {
  const result = guardAfter(({ git, write }) => {
    git("rm", "-q", ".changeset/old-entry.md");
    write("packages/core/package.json", json({ ...CORE, version: "0.7.1" }));
    write("packages/cli/package.json", json({ ...CLI, version: "0.7.1" }));
    write("packages/core/CHANGELOG.md", "# @comvi/core\n\n## 0.7.1\n");
  });

  assert.equal(result.status, 0, result.output);
});

test("CLI: a minor release commit that also moves @comvi/* peer ranges → passes", () => {
  const result = guardAfter(
    ({ git, write }) => {
      git("rm", "-q", ".changeset/old-entry.md");
      write("packages/core/package.json", json({ ...CORE, version: "0.8.0" }));
      write(
        "packages/cli/package.json",
        json({ ...CLI, version: "0.8.0", peerDependencies: { "@comvi/core": "^0.8.0" } }),
      );
    },
    "main",
    ({ write }) =>
      write(
        "packages/cli/package.json",
        json({ ...CLI, peerDependencies: { "@comvi/core": "^0.7.0" } }),
      ),
  );

  assert.equal(result.status, 0, result.output);
});

test("CLI: changesets consumed but a source file changed too → fails", () => {
  const result = guardAfter(({ git, write }) => {
    git("rm", "-q", ".changeset/old-entry.md");
    write("packages/core/package.json", json({ ...CORE, version: "0.7.1" }));
    write("packages/core/src/x.ts", "export const x = 2;\n");
  });

  assert.equal(result.status, 1);
  assert.match(result.output, /packages\/core\/src\/x\.ts/);
});

test("CLI: a version bump without consuming a changeset → fails", () => {
  const result = guardAfter(({ write }) =>
    write("packages/core/package.json", json({ ...CORE, version: "0.7.1" })),
  );

  assert.equal(result.status, 1);
});

/**
 * Packages whose `src/` the next tests change: cli and vite-plugin inline the private
 * typegen, next (with a src/ of its own) inlines typegen and the private locale-routing (they list them in
 * devDependencies, as the real manifests do); `@comvi/sketch` is private and inlined
 * by nobody.
 */
function withInliners({ write }) {
  const inlines = (deps) => Object.fromEntries(deps.map((name) => [name, "workspace:*"]));
  write(
    "packages/cli/package.json",
    json({ ...CLI, devDependencies: inlines(["@comvi/typegen"]) }),
  );
  write(
    "packages/vite-plugin/package.json",
    json({
      name: "@comvi/vite-plugin",
      version: "0.7.0",
      files: ["dist"],
      devDependencies: inlines(["@comvi/typegen"]),
    }),
  );
  write(
    "packages/next/package.json",
    json({
      name: "@comvi/next",
      version: "0.7.0",
      files: ["dist"],
      devDependencies: inlines(["@comvi/locale-routing", "@comvi/typegen"]),
    }),
  );
  write("packages/next/src/index.ts", "export {};\n");
  write("packages/typegen/src/index.ts", "export {};\n");
  write(
    "packages/locale-routing/package.json",
    json({ name: "@comvi/locale-routing", private: true }),
  );
  write("packages/locale-routing/src/index.ts", "export {};\n");
  write("packages/sketch/package.json", json({ name: "@comvi/sketch", private: true }));
  write("packages/sketch/src/index.ts", "export {};\n");
}

const changesetFor = (...names) =>
  `---\n${names.map((name) => `"${name}": patch\n`).join("")}---\n\nNew.\n`;

for (const [name, file, names, needs] of [
  [
    "a published package's src with a changeset naming another package",
    "packages/cli/src/index.ts",
    ["@comvi/react"],
    "packages/cli/src changed, but no changeset names @comvi/cli.",
  ],
  [
    "the private typegen's src with a changeset naming no package that inlines it",
    "packages/typegen/src/index.ts",
    ["@comvi/core"],
    "packages/typegen/src changed, but no changeset names @comvi/cli or @comvi/next or @comvi/vite-plugin.",
  ],
  [
    "the private locale-routing's src with a changeset naming only a typegen inliner",
    "packages/locale-routing/src/index.ts",
    ["@comvi/cli", "@comvi/vite-plugin"],
    "packages/locale-routing/src changed, but no changeset names @comvi/next.",
  ],
]) {
  test(`CLI: ${name} → fails, naming what it needs`, () => {
    const result = guardAfter(
      ({ write }) => {
        write(file, "export const changed = 1;\n");
        write(".changeset/new-entry.md", changesetFor(...names));
      },
      "main",
      withInliners,
    );

    assert.equal(result.status, 1, result.output);
    assert.ok(result.output.includes(needs), result.output);
  });
}

test("CLI: a new private package nobody inlines → passes without a changeset", () => {
  const result = guardAfter(
    ({ write }) => {
      write(
        "packages/draft/package.json",
        json({
          name: "@comvi/draft",
          private: true,
          files: ["dist"],
          scripts: { build: "vite build --config vite.config.dev.ts" },
        }),
      );
      write("packages/draft/vite.config.dev.ts", "export default {};\n");
      write("packages/draft/src/index.ts", "export {};\n");
    },
    "main",
    withInliners,
  );

  assert.equal(result.status, 0, result.output);
});

for (const [name, change] of [
  [
    "a private package that a published one inlines",
    ({ write }) => write("packages/typegen/src/index.ts", "export const changed = 1;\n"),
  ],
  [
    "a private package that becomes published",
    ({ write }) => write("packages/sketch/package.json", json({ name: "@comvi/sketch" })),
  ],
  [
    "a published package that becomes private",
    ({ write }) =>
      write("packages/next/package.json", json({ name: "@comvi/next", private: true })),
  ],
]) {
  test(`CLI: ${name}, without a changeset → fails`, () => {
    const result = guardAfter(change, "main", withInliners);

    assert.equal(result.status, 1, result.output);
  });
}

for (const [name, change] of [
  [
    "a published package's src with a changeset naming it among others",
    ({ write }) => {
      write("packages/cli/src/index.ts", "export const changed = 1;\n");
      write(".changeset/new-entry.md", changesetFor("@comvi/react", "@comvi/cli"));
    },
  ],
  [
    "the private typegen's src with a changeset naming one package that inlines it",
    ({ write }) => {
      write("packages/typegen/src/index.ts", "export const changed = 1;\n");
      write(".changeset/new-entry.md", changesetFor("@comvi/vite-plugin"));
    },
  ],
  [
    "a src change whose package is named by an edited existing changeset",
    ({ write }) => {
      write("packages/core/src/x.ts", "export const x = 2;\n");
      write(".changeset/old-entry.md", '---\n"@comvi/core": patch\n---\n\nOld, reworded.\n');
    },
  ],
  [
    "a private package nobody inlines, with any changeset",
    ({ write }) => {
      write("packages/sketch/src/index.ts", "export const changed = 1;\n");
      write(".changeset/new-entry.md", changesetFor("@comvi/core"));
    },
  ],
  [
    "a published package removed with its src, with a changeset naming another package",
    ({ git, write }) => {
      git("rm", "-rq", "packages/next");
      write("packages/core/src/x.ts", "export const x = 2;\n");
      write(".changeset/new-entry.md", changesetFor("@comvi/core"));
    },
  ],
  [
    "a src test file with a changeset naming another package",
    ({ write }) => {
      write("packages/cli/src/index.test.ts", "// test\n");
      write("packages/core/src/x.ts", "export const x = 2;\n");
      write(".changeset/new-entry.md", changesetFor("@comvi/core"));
    },
  ],
]) {
  test(`CLI: ${name} → passes`, () => {
    const result = guardAfter(change, "main", withInliners);

    assert.equal(result.status, 0, result.output);
  });
}

test("releasedFiles: files git diff <tag> HEAD does not list, and manifests changed in devDependencies alone", () => {
  const sides = {
    release: {
      "packages/a/package.json": json(BASE),
      "packages/b/package.json": json(BASE),
    },
    head: {
      "packages/a/package.json": json({ ...BASE, devDependencies: { vitest: "^4.2.0" } }),
      "packages/b/package.json": json({ ...BASE, dependencies: { commander: "^15.0.0" } }),
    },
  };
  const read = (side, file) => sides[side][file] ?? null;
  const differ = new Set(["b.ts", "c.ts", "packages/a/package.json", "packages/b/package.json"]);
  const files = [
    "a.ts",
    "b.ts",
    "c.ts",
    "gone.ts",
    "packages/a/package.json",
    "packages/b/package.json",
  ];

  assert.deepEqual(
    [...releasedFiles(files, differ, read)],
    ["a.ts", "gone.ts", "packages/a/package.json"],
  );
});

/**
 * A release line `rel` cut from the base: `released(write)` is committed and
 * tagged v0.8.0, then `afterTag(write)` is committed on `rel` untagged. The
 * topic branch then gets `head(write)`; the guard runs with `--release-ref rel`.
 */
function guardAgainstRelease({ released, afterTag = () => {}, head, tag = "v0.8.0" }) {
  return guardAfter(
    ({ git, write }) => {
      git("checkout", "-qb", "rel");
      released(write);
      git("add", "-A");
      git("commit", "-q", "--allow-empty", "-m", "release");
      if (tag) git("tag", tag);
      afterTag(write);
      git("add", "-A");
      git("commit", "-q", "--allow-empty", "-m", "after the release");
      git("checkout", "-q", "topic");
      head(write);
    },
    "main",
    () => {},
    ["--release-ref", "rel"],
  );
}

const RELEASED_X = "export const x = 8;\n";

test("CLI --release-ref: a source file equal to the release tag → passes without a changeset", () => {
  const result = guardAgainstRelease({
    released: (write) => write("packages/core/src/x.ts", RELEASED_X),
    head: (write) => write("packages/core/src/x.ts", RELEASED_X),
  });

  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /Equal to v0\.8\.0, already released: 1 file/);
});

test("CLI --release-ref: a file changed after the tag → fails, even when it equals the release branch", () => {
  const result = guardAgainstRelease({
    released: (write) => write("packages/core/src/x.ts", RELEASED_X),
    afterTag: (write) => write("packages/core/src/x.ts", "export const x = 9;\n"),
    head: (write) => write("packages/core/src/x.ts", "export const x = 9;\n"),
  });

  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /packages\/core\/src\/x\.ts/);
});

test("CLI --release-ref: a new file absent from the release tag → fails", () => {
  const result = guardAgainstRelease({
    released: (write) => write("packages/core/src/x.ts", RELEASED_X),
    head: (write) => {
      write("packages/core/src/x.ts", RELEASED_X);
      write("packages/core/src/y.ts", "export const y = 1;\n");
    },
  });

  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /packages\/core\/src\/y\.ts/);
  assert.doesNotMatch(result.output, /^ {2}packages\/core\/src\/x\.ts$/m);
});

test("CLI --release-ref: a manifest whose dependencies changed since the tag → fails", () => {
  const result = guardAgainstRelease({
    released: (write) => write("packages/core/package.json", json(CORE)),
    head: (write) =>
      write("packages/core/package.json", json({ ...CORE, dependencies: { "x-dep": "^1.0.0" } })),
  });

  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /packages\/core\/package\.json/);
});

test("CLI --release-ref: a manifest that differs from the tag in devDependencies alone → passes", () => {
  const released = { ...CORE, version: "0.8.0", dependencies: { "x-dep": "^1.0.0" } };
  const result = guardAgainstRelease({
    released: (write) => write("packages/core/package.json", json(released)),
    head: (write) =>
      write(
        "packages/core/package.json",
        json({ ...released, devDependencies: { vitest: "^4.2.0" } }),
      ),
  });

  assert.equal(result.status, 0, result.output);
});

test("CLI --release-ref: no v* tag reachable from the ref → fails closed", () => {
  const result = guardAgainstRelease({
    released: (write) => write("packages/core/src/x.ts", RELEASED_X),
    head: (write) => write("packages/core/src/x.ts", RELEASED_X),
    tag: null,
  });

  assert.equal(result.status, 2, result.output);
  assert.match(result.output, /No v\* release tag reachable from rel/);
});

test("ci.yml: the guard reads the release tag from origin/main, with tags fetched", () => {
  const workflow = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");
  const job = workflow.split("- name: Verify changeset for published package changes")[0];
  const step = workflow
    .split("- name: Verify changeset for published package changes")[1]
    .split("- name:")[0];

  assert.match(step, /published-changes\.mjs "origin\/\$BASE_REF" --release-ref origin\/main/);
  assert.match(job, /fetch-depth: 0\n\s+fetch-tags: true/);
});
