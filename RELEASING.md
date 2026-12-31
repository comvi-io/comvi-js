# Releasing

The release captain (repo owner) runs this checklist. It covers the parts of a cut that live in this
repository; the gates themselves are documented in [CONTRIBUTING.md](./CONTRIBUTING.md).

The publishable set is 11 packages, and all 11 are in the `fixed` group of `.changeset/config.json`:
one release train, one version, one tag. They are `@comvi/cli`, `@comvi/core`, `@comvi/editor`,
`@comvi/eslint-plugin`, `@comvi/next`, `@comvi/nuxt`, `@comvi/react`, `@comvi/solid`,
`@comvi/svelte`, `@comvi/vite-plugin` and `@comvi/vue`. `packages/locale-routing` and `packages/typegen` are WORKSPACE-PRIVATE
(`"private": true`, and in the config's `ignore` list) and publish nothing: they are the single
copy of code that other packages carry. `@comvi/typegen` is inlined into `@comvi/cli`,
`@comvi/eslint-plugin`, `@comvi/vite-plugin`, `@comvi/next` and `@comvi/nuxt` at build time; `@comvi/locale-routing` is
inlined into `@comvi/next` and vendored into `@comvi/nuxt`'s runtime. Every gate that enumerates
packages derives the set from the `private` flag or from that config, except
`tooling/typed-packages.mjs`, the one hand-written list: it holds the 10 published packages that
ship type declarations, every one of the 11 except `@comvi/editor`, whose only export is a classic
script.

The browser extension (`apps/chrome-extension`, `@comvi/chrome-extension`) is private as well and
in the config's `ignore` list. Its version is set by hand in `manifest.json` and `package.json`,
and no workflow of this repository builds or publishes it: section 4 is the procedure.

The release tooling still supports an independently versioned package (one published outside the
`fixed` group keeps its own version in the tag body, `manifest.json` and the archive). Nothing uses
that path today.

## 1. Before the cut

- [ ] `pnpm test:release --node22 <dir of Node 22's bin> --www <the platform repo's apps/www, built>`
      locally, in the foreground. It is
      `scripts/release-gates.mjs`: every gate a release runs, in order, stopping at the first
      failure — the build first, then lint, typecheck, formatting, every package's unit and type
      tests, the release tooling's tests (among them the mutation registry, which may hold no
      stale entry, and the engines floor), export names on the fresh `dist`, the declarations'
      process references, package contracts, the production-dependency audit (`audit:published`, which needs the network), the examples' catalogs (`examples:sync-locales --check`), publint, types-exports, the inlined version, the
      Node entries, `size`, the bundler matrix, the README snippets (lint, types, links), the Next README's Setup on Next 16 (`check:next-readme-setup`), the public-wording check, the
      strict consumer, the typegen e2e, the README links and the website guides' snippets (against
      the `--www` app's build and sources), the type benches, the IDE type check (`check:types-ide`), the extension's tests, Vue's browser suite, and the test-app
      stands: the default set and the floor stands on this Node (24), the Node 22 floor stands on
      Node 22 (`--node22` or `COMVI_NODE22`; without it the run refuses rather than skip them). Then the examples in both modes (`examples:e2e:all`), and last the browser coverage check on the two reports they wrote (`check:browser-coverage`: the check `release.yml`'s `verify` runs before it publishes).
      `pnpm test:release --list --node22 <dir> --www <dir>` prints the plan. Every step runs with
      `TURBO_FORCE=true`, so no gate passes on a result turbo replays from its cache. A root
      script that checks something by its name (`check:*`, `test:*`, `audit:*`, `docs:*`,
      `examples:*`, `extension:*`, `typegen:*`, `bundler-matrix`, `perf`, `mutation`) that is not
      a gate is listed in `NOT_RELEASE_GATES` with its reason (`scripts/release-gates.test.mjs`
      fails on one that is neither).
- [ ] **Run `pnpm test:release` on the release commit itself**, the exact SHA that `release.yml`
      will publish. CI is not that run. `release.yml`'s `ci-green` waits for any successful
      `ci.yml` run of the SHA, and `ci.yml` does not cover the release: its `examples-e2e`,
      `test-apps-smoke` and `test-apps-smoke-nuxt-floors` jobs run only when their change
      detection finds a change (a release commit that touches only versions and changelogs skips
      them, and a skipped job does not fail the run); it never runs `check:next-readme-setup`,
      `check:readme-links`, `check:snippets:content` or `check:types-ide`; and its
      `cancel-in-progress` concurrency can cancel the run of an earlier push to the same branch.
      Only the local aggregate runs every gate on one commit.
- [ ] **The `Version matrix` workflow is green on the release commit.** It runs weekly, so
      dispatch it on that SHA (`gh workflow run version-matrix.yml --ref <branch>`, then
      `gh run list --workflow version-matrix.yml --commit <sha>` shows `success`). It builds the
      examples from the packed tarballs on the edges of the peer ranges (Vite 5.0.0, 6.0.0, 7.0.0,
      7, 8.0.0 and the latest; Next 15.5.29, 16.4.5 and the latest with TypeScript 5.9, 6 and 7;
      Nuxt 3.12.3, 4.0.0 and the latest; a SvelteKit dev server's development report on Vite 6.0.0, 7 and the latest;
      `scripts/version-matrix/cases.mjs`). Its "latest" moves without a commit of ours, so a
      green run of an earlier commit proves nothing about this one.
- [ ] `node scripts/perf.mjs --compare-ref <last release ref>` (a timing bench: read, not gated).
- [ ] **The four jobs that stage and promote (`rc-stage`, `rc-promote`, `stage`, `promote`) run
      in the GitHub environment `npm-publish`.** Its rules: it runs
      from `main` and `release/*` only, the owner approves every job in the Actions UI before it
      starts, and administrators cannot bypass it. On npmjs.com every one of the 11 published
      packages' trusted publisher names the same environment (**Environment name**:
      `npm-publish`), so npm refuses a token from any run outside it: a changed `release.yml`
      dispatched from another branch publishes nothing. A release candidate is therefore
      dispatched from `main` or a `release/*` branch. Tags are protected by a ruleset of their
      own: they can be created, not moved or deleted.
- [ ] On npmjs.com, every one of the 11 published packages' trusted publisher (this repository,
      `release.yml`) allows two actions: **`npm stage publish`** and **`npm dist-tag`**. A trusted
      publisher created before 2026-05-20 allows only `npm publish`. Without `npm stage publish`
      the stage job fails for that package. Without `npm dist-tag` the promote job cannot move
      `latest` or `next`: the run then ends with everything on npm under the staging tag only and
      exits 1. `npm publish` itself is not used and can be turned off. The workflow installs
      npm 11.21.0: `npm stage` needs 11.15.0 or later, and 11.21.0 is the first npm 11 whose OIDC
      token covers `npm dist-tag`. Approving or rejecting a stage needs a maintainer account with
      2FA; CI cannot do it. **Verify both facts against
      [docs.npmjs.com/trusted-publishers](https://docs.npmjs.com/trusted-publishers) before GA**:
      they were read there on 2026-10-04 and nothing in CI exercises them. A release candidate
      (section 2) uses the same staging-and-promotion code with `next`, so a published candidate
      proves the OIDC dist-tag path before GA depends on it: 0.8.0-rc.0 was promoted to `next` this way on 2026-12-07.
- [ ] **`@comvi/editor` is a new npm name in 0.8.** It replaces `@comvi/plugin-in-context-editor`
      and was created on npm with this repository's `release.yml` as its trusted publisher (**Allow
      npm dist-tag** on) before 0.8.0-rc.0, which published it. Check the setting is still there before GA: without it the train stops at `@comvi/editor`. If npm requires a first
      publish by hand to create the name, decide its version and dist-tag beforehand: it cannot be
      a version the train will publish. The old name is no longer in the workspace or the `fixed`
      group and must never receive a 0.8 version.
- [ ] **`@comvi/eslint-plugin` is a new npm name.** It is in the `fixed` group, so the train stops at
      it until the name is set up. npm gives a name's first version `latest` whatever tag it is
      published with, and `latest` cannot be removed: a first version from an RC run would leave
      that RC on `latest` until GA. So, in this order, before the first run that publishes it:

      1. By hand, publish a placeholder `0.0.0`, a version the train never publishes: a directory
         with a `package.json` (name, version, license, repository) and a README that says what it
         is, then `npm publish --access public`. It takes `latest`.
      2. On npmjs.com, set this repository's `release.yml` as its trusted publisher (environment
         `npm-publish`, **`npm stage publish`** and **`npm dist-tag`** allowed).
      3. `npm view @comvi/eslint-plugin dist-tags` shows `latest: 0.0.0`. An RC then moves `next`
         only, and GA moves `latest` to the release.
      4. After GA, `npm deprecate @comvi/eslint-plugin@0.0.0 "Placeholder: install latest"`.

- [ ] Read the pending changesets. `pnpm exec changeset status --verbose` shows the version the cut
      will produce. With `@changesets/cli` 3, a plugin peer range that the next version falls
      outside of makes changesets bump the peer dependents by patch, no longer by major (cli 2
      escalated the whole fixed group to `1.0.0`). The ranges themselves are still this repo's
      policy: `pnpm release:version` runs `scripts/sync-peer-ranges.mjs` **before**
      `changeset version` (`scripts/version-release.mjs`), which pins them to the exact version
      being cut, a patch release too (`@comvi/next`'s `@comvi/core` and `@comvi/react` peers).
      The `pack` job refuses a packed tarball whose `@comvi/*` peer or dependency is not its own
      version.
      Never run bare `pnpm changeset version` in place of `pnpm release:version`.

## 2. Release candidates (`rc.N`)

A release is preceded by release candidates `<version>-rc.0`, `-rc.1`, … published under the npm
dist-tag `next`. The cycle:

1. **Cut a candidate.** Dispatch `Release` with the `rc` input set to N, from a ref whose head
   commit has a green CI run: `gh run list --commit <sha> --workflow CI` shows `success`. Apart from the
   browser suite below, the candidate's jobs run no tests. Before every candidate:
   - [ ] **A cold pass ran on that commit**: one agent per framework (React, Next, Vue, Nuxt,
         Svelte, SvelteKit, Solid, SolidStart, vanilla) builds a new app from the published docs
         alone, on the versions a reader would install today, and reports where the docs or the
         packages fail it. Each finding is fixed or listed for the next candidate before the
         dispatch. Unit tests and the examples did not catch what the 0.8 cold passes found
         (the plugin failing to load on Vite 5 and 6, `withComvi()` on TypeScript 7).
   - [ ] **The `Version matrix` workflow is green on that commit** (section 1).
2. **Check it.** The workflow runs `examples:e2e` on the candidate's tarballs itself. By hand,
   against what npm now serves under `next`:
   - `pnpm bundler-matrix --from-registry next`;
   - `node scripts/examples-use-tag.mjs next`, then `pnpm examples:verify` (put the ranges back
     with `node scripts/examples-use-tag.mjs ^<version>` before committing anything);
   - `pnpm docs:quickstart --content <site docs directory> --from-registry next` and
     `pnpm check:strict-consumer --from-registry next`;
   - an extension built against the candidate: section 4, its build and check steps. Whether a
     candidate's build goes to the store is part of the decision at the end of section 4.
3. **The next candidate.** A fix found on `rc.N` lands as its own PR; the gates the change
   touches run on it, and then `Release` is dispatched with the NEXT number, N+1, from the new
   commit. The checks of step 2 that the change can affect run again on `rc.N+1`. Never dispatch
   a number that was already used (see below).
4. **GA.** The last `rc.N` has passed every check of step 2, and
   `git diff <commit of the last rc.N>..<GA candidate> -- packages apps/chrome-extension` holds
   only what the release commit writes: versions and peer ranges in `package.json`, and
   `CHANGELOG.md`. Then section 3.

The candidate is cut by four jobs, and none holds more than it needs:

1. `rc-pack` (read-only) rewrites versions in its own working tree only (`scripts/rc-version.mjs`),
   builds after the rewrite so the inlined runtime version matches what npm receives, asserts that
   with `node tooling/check-inlined-version.mjs`, and runs `scripts/publish-candidate.mjs pack`: it
   packs once, writes `SHA256SUMS`, and uploads the tarballs. The digest of `SHA256SUMS` is its
   output.
2. `rc-verify` (read-only, no npm token, writes no outputs) downloads those tarballs and runs
   `examples:e2e` in both modes against them (`--tarballs`). It installs third-party packages, so it
   is treated as untrusted: it can stop a publish, never shape one.
3. `rc-stage` holds the OIDC token, installs and builds nothing, downloads `rc-pack`'s artifact,
   checks `SHA256SUMS` against `rc-pack`'s digest and the directory against `SHA256SUMS` (any file
   not listed is refused), reads each tarball's name and version from its own `package.json`, and
   stages those files with `npm stage publish <tgz>` under the candidate's staging dist-tag.
   Nothing is public yet.
4. You approve the stages on npm, `@comvi/core` first, then `rc-promote`. It uploads nothing,
   waits for npm to show the whole set with the candidate's bytes, and moves `next`. This is the
   same flow as GA: see "Three approvals" in section 3.

npm keeps every version it published, so after a partial approval some versions exist under the
staging tag only. Finish it with "Re-run failed jobs", or reject the stages and dispatch the next rc
number. Do not dispatch the same rc number again: the new dispatch packs a new candidate with
other bytes, and its stage or promote refuses it, because npm already holds the first candidate's
stages or versions. The RC candidate artifact is kept for 30 days, the same as GA's, so "Re-run
failed jobs" can download it for as long as GitHub allows the re-run.

A dispatch that leaves `rc` empty is the GA path, and it is refused on every ref except `main`: the
`ga-guard` job fails with the ref it was given, and `version`, `pack`, `verify`, `stage` and
`promote` are skipped. So a candidate dispatched from a release branch with the input forgotten publishes nothing.

## 3. The cut

- [ ] Merge the release branch to `main`.
- [ ] The `main` push runs `release.yml`, which calls `pnpm release:version` through
      `changesets/action` and opens the release PR. The same commit moves every `@comvi/*` range
      in `examples/*/package.json` and `examples/README.md` to `^<version>`, so the StackBlitz
      badges on `main` ask for the new version only once it is merged (a pre-release version
      leaves them alone). Re-run `pnpm examples:verify` after the version bump: that is when the
      peer ranges and the examples' ranges meet.
- [ ] Read the generated CHANGELOGs before merging the release PR.
- [ ] The release PR needs a green `CI` run on its own commit before it is merged. The PR is
      opened with `GITHUB_TOKEN`, and GitHub starts no workflow for events that token causes, so
      `CI` does not run on it by itself: close the PR and reopen it. The local equivalent is
      `pnpm test:release` (section 1). `release.yml`'s `stage` and `rc-stage` (and so the promote
      jobs) also wait for it: `ci-green` passes only when a `ci.yml` run on the released commit
      succeeded.
- [ ] Merging the release PR releases through the `pack`, `verify`, `stage` and `promote` jobs:
      the same chain as a release candidate, with `--tag latest` and git tags pushed for each
      package. A red `examples:e2e` on the candidate stops the run before anything reaches npm; its
      diagnostics are the `release-ga-examples-e2e` artifact.
- [ ] **Three approvals: GitHub `stage`, then npm (2FA), then GitHub `promote`.** Nothing is
      public until you approve it on npm.

      1. Approve the `stage` job in the Actions UI. It runs `npm stage publish` for each tarball
         npm does not have yet, `@comvi/core` first, under the candidate's staging dist-tag
         `release-<first 12 hex of the SHA256SUMS digest>`. A failed stage does not stop the
         others. The job summary lists each package with its stage id, its sha1 shasum and its
         expected integrity.
      2. If the summary says staging is incomplete, do not approve anything on npm. Use "Re-run
         failed jobs". On the re-run, npm's "version already staged" answer for a package counts
         as staged by the earlier attempt, and the summary marks that row UNVERIFIED: CI cannot
         read a stage back, so it cannot tell its own stage from another run's. On a first
         attempt the same answer fails the job: another run's stage holds that version.
      3. For every UNVERIFIED row, find the stage with `npm stage list <name>` or
         `npm stage view <id>` and check that npm shows exactly the shasum in the summary and
         this run's `release-…` tag. If either differs, approve nothing: reject that stage
         (`npm stage reject <id>`), then use "Re-run job" on the `stage` job itself. "Re-run
         failed jobs" skips a green `stage`; re-running that one job reuses the original pack.
         Optional for the other rows: `npm stage download <id>` fetches a staged
         tarball, whose sha512 must be the integrity in the summary.
      4. Approve the stages on npm, `@comvi/core` first, then the others: on npmjs.com in each
         package's Staged Packages tab, or with `npm stage approve <id>` (2FA). The summary
         prints these commands in order, only when nothing failed.
      5. Approve the `promote` job. It uploads nothing. It asks npm about every package until all
         are visible or 10 minutes pass (one deadline for the set), and prints a table per
         package: `on npm` or `MISSING`, `on latest` or `NOT on latest`, and whether the bytes
         match. Only when every package is on npm with the candidate's bytes does it move
         `latest`, with `npm dist-tag add` for each package not already there, and then remove
         every `release-*` dist-tag that names the promoted version. A missing provenance
         attestation (`dist.attestations`) is a warning, not a failure.

- [ ] **Promote within 30 days.** The candidate artifact, which `promote` downloads, is kept for
      30 days. After that, if nothing is approved on npm yet, reject every stage and start a
      fresh release. If only some stages are approved, a fresh run packs new bytes: follow the
      byte-compare recovery under "A partial train can only be finished by a candidate with the
      same bytes" in "Known release-tooling gaps" below. If every stage is approved (every version
      is public), a fresh run finds nothing pending and skips promotion. Promote by hand:

      1. Compare the bytes as in that recovery's step 1.
      2. For each package, `@comvi/core` first: `npm dist-tag add <name>@<version> latest`
         (`next` for an rc), then `npm dist-tag rm <name> release-…`.
      3. GA only: push the package git tags and `v<version>` at the release commit, then create
         the GitHub Release by hand, or by running `.github/scripts/create-combined-release.mjs`
         with the env of the release step.

- [ ] **One promote at a time.** `rc-promote` and `promote` share the job-level concurrency group
      `release-promote` across every ref and rc number, so two promotes do not run at once.
      GitHub keeps at most one running and one pending job per group: a newer pending promote
      can replace an older pending one, which is then cancelled. GitHub does not document
      whether a job waiting for environment approval holds the group. If a promote is
      cancelled, re-run it ("Re-run failed jobs").
- [ ] **A staging tag npm will not remove** (a failed `npm dist-tag rm release-*` that npm still
      shows, or whose tags npm cannot read back) fails `promote` after `latest` moved: exit 1,
      `published=false`, and no GitHub
      Release. "Re-run failed jobs" on `promote` removes it, moves nothing twice and then creates
      the Release.
- [ ] **The first real run:** if a package is re-staged on "Re-run failed jobs", check in the log
      that npm answered with the conflict code (E409 or EPUBLISHCONFLICT) that counts as "staged
      by an earlier attempt". If npm answered with another code, the step failed: reject every
      stage and start a fresh run.
- [ ] **To abandon a staged release,** run `npm stage reject <id>` for each staged package (2FA),
      or reject them on npmjs.com. Rejecting deletes the stage and frees the version. Nothing was
      public, and `latest` did not move. Then fix the cause and run the release again.
- [ ] **Only re-run failed jobs.** Once `stage` has run, never use "Re-run all jobs", whether or
      not you approved anything on npm: `pack` would pack again, the new bytes match none of the stages or versions on npm, and
      `promote` refuses them. Do not start a fresh workflow run to finish a partial release
      either. Once every version is on npm, a fresh run's `pack` finds nothing pending and stops.
      After a partial release it packs a new candidate, and the `stage` step refuses it before
      staging anything when the versions already on npm are tagged at an older commit, or when
      they hold neither the new candidate's staging tag nor its bytes.
- [ ] **The candidate is one transaction.** Each version npm has gets its git tag at the
      checked-out release commit. Only when every package is on `latest` does `promote` also push
      `v<version>` at that same commit and report `published=true` with the full set. Otherwise
      it reports `published=false`, exits 1, and no GitHub Release is created. A partial train is
      on npm only under the staging tag, so `npm i @comvi/<pkg>` keeps resolving to the previous
      release. After approving the missing stages on npm, "Re-run failed jobs" on `promote`
      finishes it: it moves `latest` for every package not yet on it and pushes any missing tag.
      **The candidate's bytes are its identity.** Before it moves `latest` or `next`, and before
      it creates or pushes any git tag, `promote` compares npm's `dist.integrity` of every
      candidate on npm with the sha512 of the candidate's own tarball. Any mismatch, or an
      integrity npm does not show, refuses everything: `published=false`, exit 1, and a message
      naming each package with the expected and the found integrity. This holds with and without
      git tags, so it covers the RC path too. If the versions on npm mix two candidates, no run
      can finish them: release a new version. An existing tag at a different commit stops the
      job with both SHAs: decide by hand, and never move a tag that names released bytes.
      Promotion never moves a dist-tag backwards. If `latest` (or `next`) already names a newer
      version of any package, the job names both versions, moves nothing and exits 1.
      npm can take minutes to show a version: it showed `@comvi/react@0.6.0` about 4 minutes after
      accepting it. `COMVI_PUBLISH_VISIBLE_POLL_MS` (15 seconds) and
      `COMVI_PUBLISH_VISIBLE_WAIT_MS` (10 minutes) set the two times. An `npm view` that hangs is
      given at most `COMVI_PUBLISH_READ_TIMEOUT_MS` (30 seconds) and never more than is left of
      the wait, and no read starts after the wait runs out. A wait setting that is not a positive whole number of milliseconds stops
      `stage` before anything is staged. An integrity npm does not show yet is asked again with
      backoff, for about 30 seconds, before it counts as `none`.
- [ ] `.github/scripts/create-combined-release.mjs` then creates the combined GitHub Release from
      the candidate tarballs. It refuses unless `v<version>` exists at the checked-out commit and
      the published set is everything `SHA256SUMS` lists. It passes `--verify-tag` to
      `gh release create`, so the tag is never created from the default branch's newer head. The
      tag is the release train's version; independently versioned packages appear in the notes and in
      `manifest.json` at their own version. If that step fails, npm is already live: re-run the
      `promote` job, which reconciles everything and reaches the release step again. If an earlier
      attempt created the release but failed to upload the archive, the step finds the release with
      `gh release view` and re-uploads the archive with `gh release upload --clobber` instead of
      failing on "already exists". The release notes of the existing release are kept. The notes
      are built to stay under 100,000 characters, because GitHub rejects a body above 125,000:
      `.github/release-notes/<version>.md` comes first when it exists (it must not contain an HTML
      comment, anywhere: the `pack` job fails on any `<!--`; to show one in a code sample, write
      `&lt;!--` inside `<pre><code>`), then one section per package
      from its CHANGELOG, and a section that does not fit its share is cut at a line and ends with
      a link to that package's `CHANGELOG.md` at the release tag. To read the notes beforehand, run
      the script with `COMVI_RELEASE_DRY_RUN=1` and `COMVI_RELEASE_BODY_FILE=<path>`. The
      archive is reproducible for a given Node build, so a re-upload from the same runner setup
      does not change the bytes of the asset: entries in a fixed order, owner 0, fixed modes, every
      time and `manifest.json`'s `generatedAt` taken from the release commit, and no gzip
      timestamp. The gzip stream comes from Node's bundled zlib, so if `setup-node` resolves a
      different Node patch release between the first attempt and a re-run, the archive bytes can
      still differ; the tarballs inside and their `SHA256SUMS` cannot. By hand, from
      the release commit with the tags fetched, run it with `PUBLISHED_PACKAGES=<the full set>` and
      `COMVI_RELEASE_TARBALLS_DIR=<the downloaded candidate>`.

## 4. The browser extension

The extension works with exactly one editor version. The `@comvi/editor` version of the workspace
it is built from is baked into the build (`apps/chrome-extension/vite.config.ts`), and on **Enable
editor** the site's core loads
`https://cdn.jsdelivr.net/npm/@comvi/editor@<that version>/dist/standalone.iife.js`. An editor fix
reaches users only with an extension release. jsDelivr caches an exact version permanently, and its
purge does not affect exact-version links, so the release workflow asks jsDelivr for nothing
(`scripts/release-workflow.test.mjs` holds that, and that the extension never asks for an alias).

The extension drives only a site whose core exposes the protocol-2 handle (`x.p === 2`); the entry
the 0.7.1 core puts on the page has no handle. Building, checking and releasing it are three
separate steps, and the check needs the editor version on npm.

### Build

- [ ] Build from a versioned tree. For GA: the merge of the release PR, whose
      `packages/editor/package.json` holds the version being released. For a candidate: a clean
      checkout of the candidate's commit, then `node scripts/rc-version.mjs --rc <N>` (working tree
      only, never committed), since the committed tree holds the previous release's version.
- [ ] One build serves one platform: `VITE_COMVI_API_BASE_URL` is baked into the code and into
      `host_permissions`, and every build fails without it. For production, in
      `apps/chrome-extension`: `VITE_COMVI_API_BASE_URL=https://api.comvi.io pnpm zip`. It builds,
      runs the artifact test for that origin and writes `comvi-extension.zip`. For another
      platform (staging): `VITE_COMVI_API_BASE_URL=<origin> pnpm build`, and use `dist/`
      unpacked; the `zip` script checks the production origin only.

### Check

- [ ] The artifact test, for the build's origin:
      `COMVI_EXPECT_API_ORIGIN=<origin> pnpm --filter @comvi/chrome-extension exec vitest run src/__tests__/artifacts.test.ts`.
      It fails if the baked editor version is not the workspace one, if `host_permissions` is not
      exactly that origin, or if `dist/` holds an editor bundle or anything that could load a
      remote script. `pnpm zip` has run it for production.
- [ ] jsDelivr serves the published editor, byte for byte. Possible only once that version is on
      npm. The two lines must be equal:

  ```sh
  curl -fsS https://cdn.jsdelivr.net/npm/@comvi/editor@<version>/dist/standalone.iife.js | shasum -a 256
  npm pack @comvi/editor@<version> && tar -xOzf comvi-editor-<version>.tgz package/dist/standalone.iife.js | shasum -a 256
  ```

- [ ] In Chrome: load the build unpacked (`chrome://extensions`, Developer mode; for the zip, its
      unzipped contents), open a site on the same core version that uses the build's platform,
      press **Enable editor**, and check that the editor starts and a saved translation reaches
      the platform.
- [ ] Record `shasum -a 256 comvi-extension.zip` of the zip that passed.

### Release

- [ ] Before the upload, `shasum -a 256` of the file being uploaded equals the recorded one.
- [ ] Upload it in the Chrome Web Store dashboard. Each upload needs a larger `version` in
      `manifest.json` than the store's current one, and that version is one to four
      dot-separated integers: a candidate's `0.8.0-rc.N` is not one.
- [ ] The store publishes after its review: at once, or, with **Defer publish**, when the owner
      publishes it, within 30 days of the review.
- [ ] Install the extension from the store and run the editor scenario on a 0.8 site against
      the production platform.

### Store and npm: the order

Whatever the order, the store's extension and the sites move together. Once the store publishes
this extension, sites on 0.5 to 0.7 lose in-context editing, since the extension does not drive
them; until it does, the store's previous extension does not load the editor on 0.8 sites.

**Decided by the owner on 2026-12-07: npm first, then the Chrome Web Store (option a).** The
order: publish 0.8.0 to npm; check that npm and jsDelivr serve the 0.8.0 editor; build the
extension from the tree that has 0.8.0 (the build bakes the editor version in); check that zip in
a browser; upload it and publish it in the store. Until the store publishes it, the editor does
not work on 0.8 sites, and if the store rejects the build, 0.8.0 is `latest` without a working
editor until a fixed build passes. The options that were considered:

- **a.** npm publish, then the check, the upload, and the store's publication. The zip is checked
  before it is uploaded. Between npm and the store's publication the editor does not work on 0.8
  sites, and if the store rejects the build, 0.8.0 is `latest` without a working editor.
- **b.** Upload before npm with **Defer publish**, and publish in the store after the npm and
  jsDelivr checks. The review is over before GA. The uploaded zip cannot be checked in a browser
  before the upload, because its editor version is not on npm yet.
- **c.** A build with the 0.8.0 editor in the store before npm is not possible: the file it asks
  for does not exist yet.
- **d.** Before GA, upload a production build of the last `rc.N`, whose editor is on npm and
  jsDelivr and stays there. The zip is checked end to end before the upload, and the review is
  over before GA. Sites on 0.5 to 0.7 lose editing earlier, before GA; a new `rc.N` after the
  upload means a new upload; and the store keeps a build with a candidate editor until the next
  extension release, because the build with the 0.8.0 editor needs a larger manifest version than
  the one uploaded.

Current users of the extension are not told separately (the owner's decision, 2026-12-07): no
notice in the popup, the release notes or the store description.

## 5. After GA

- [ ] **Retire the `next` dist-tag.** Release candidates publish under `--tag next` and nothing
      moves it afterwards, so `npm i @comvi/core@next` keeps resolving to the last candidate after
      GA ships. For every package a candidate published, either remove the tag or point it at the
      GA version:

  ```sh
  # inspect first
  npm dist-tag ls @comvi/core
  # then, per package
  npm dist-tag rm @comvi/<pkg> next
  ```

      The 11 published names are `cli`, `core`, `editor`, `eslint-plugin`, `next`, `nuxt`, `react`, `solid`,
      `svelte`, `vite-plugin`, `vue`.

- [ ] **Deprecate the names that left in 0.8**, with the owner's confirmation.
      `@comvi/plugin-fetch-loader` and `@comvi/plugin-locale-detector` left the monorepo
      (`@comvi/core/cdn` and `@comvi/core/plugins` replace them):
      `npm deprecate @comvi/plugin-fetch-loader "Moved into @comvi/core/cdn since 0.8.0"`, and
      `@comvi/plugin-locale-detector` → `@comvi/core/plugins` the same way.
      `@comvi/plugin-in-context-editor` was renamed (standalone only); deprecate it once
      `@comvi/editor` 0.8.0 is on npm:
      `npm deprecate @comvi/plugin-in-context-editor "Renamed to @comvi/editor since 0.8.0; loaded by the Comvi browser extension"`.

- [ ] Re-snapshot the test manifest, and keep the post-release observation window.

## Known release-tooling gaps (recorded, not fixed)

- The RC jobs run the browser suite on the candidate but no unit tests, package-contract or size
  gate.
- **A partial train can only be finished by a candidate with the same bytes.** Every version on
  npm must hold the current candidate's bytes, so a fresh run whose build differs is refused before
  anything is promoted or tagged: in CI or by hand, with git tags or without, at a newer commit or
  at the same one. The recovery is "Re-run failed jobs" on the original run. GitHub keeps re-runs
  for about 30 days, and both candidate artifacts are kept for 30 days. Once that run can no
  longer be re-run, a fresh run is possible only if it rebuilds the same bytes. By hand, for GA,
  in this order:
  1. **Compare the bytes first.** Pack the candidate at the release commit and, for every stuck
     version, check that these two lines are equal. If any differ, stop here and bump the version:
     no run can finish this train.

     ```sh
     npm view <name>@<version> dist.integrity
     node -p "'sha512-' + require('node:crypto').createHash('sha512').update(require('node:fs').readFileSync('<tgz>')).digest('base64')"
     ```

  2. **Push the package git tag** `<name>@<version>` of every stuck version at the release commit.
  3. **Dispatch the fresh run** from that same commit.

  The fresh run applies two guards, in this order. The git-tag guard runs first: a fresh CI run,
  attempt `1`, refuses any version on npm that has no package git tag, and any package git tag at
  a commit other than the one it checked out. That is why step 2 comes before step 3. Byte
  identity then authorises the rest: if npm's `dist.integrity` of each stuck version equals the
  sha512 of the newly packed tarball, the run publishes what is missing, promotes and tags. No
  `npm dist-tag add` of the staging tag is needed, and after promotion the run removes every
  `release-*` dist-tag that names the promoted version, the older candidate's included. If the
  bytes differ after all, the run refuses and names both integrities. The RC job has no git tags,
  so for it only the byte check applies.

- **An integrity or staging-tag read can still be stale for longer than the retries.** Missing
  values are asked again with backoff for about 30 seconds, and a version missing its staging tag
  falls back to the byte check. A failed read is asked again the same way. If npm still shows no
  integrity after that, the job refuses with `found none` and says to re-run. It fails closed: nothing is promoted or tagged, and a re-run of the same run passes
  once npm catches up.
