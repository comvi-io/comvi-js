---
"@comvi/cli": minor
---

**BREAKING:** `@comvi/cli` 0.8.0 generates the 0.8 `Catalogs` declaration, reads catalogs as `@comvi/core` 0.8 reads them, and renames several flags. See [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md#comvicli) for every change.

**Breaking changes**

- `comvi typegen` writes `interface Catalogs` of the Comvi package the app declares, one member per namespace, in place of `TranslationKeys` with `"ns:key"` keys. Regenerate the file. It reads the platform's schema v2, which needs the scope `schema:read`.
- The `comvi-typegen` binary is `comvi typegen`. `comvi init --output <path>` is `--out <file>` (`-o`). `comvi check -s, --source` is `--source-locale`, with no short form. The old flags exit 4 and name the new one.
- With the default `fileTemplate`, `<locale>.json` holds the namespace named `default`. Move each old root `<locale>.json` to `<namespace>/<locale>.json` of the namespace it holds (`common/<locale>.json`). If the project also has a namespace named `default`, move its `default/<locale>.json` to `<locale>.json` only after that: a root file left in place is pushed to `default`. Without a `default` namespace, `comvi push` and `comvi translate` exit 4 and name the move.
- Paths in `.comvirc.json` resolve from the file's directory, not the working directory. Flags (`--path`, `--out`, `--from`) stay relative to the working directory.
- `apiBaseUrl` must be `https:`, or `http:` to `localhost`, `127.0.0.1` or `[::1]`, with no credentials. `comvi init --api-key` no longer writes the key into `.comvirc.json`: set `COMVI_API_KEY` in the environment or in a `.env` file kept out of git. A key from the shell goes to an `apiBaseUrl` other than `https://api.comvi.io` or localhost only when `COMVI_API_BASE_URL` is set in the shell too.
- `strictParams` and `defaultParams` in `.comvirc.json` are refused, and `comvi init --no-strict-params` is removed: every param is required.
- Exit codes. An unreadable `.comvirc.json` exits 4 in every command (0.7: 1 in `pull`, `push`, `translate` and `typegen`). `comvi typegen --check --watch` exits 4; run `--check` alone in CI. `comvi translate` exits 4 for a `400` or a route `404`, and a run with several outcomes exits with the first of 3, 4, 1 and 2.
- `comvi push` and `comvi translate` refuse a message with a syntax error, or a plural or selectordinal without `other`, which `@comvi/core` renders as its key. They exit 4, name the file and key, and upload nothing.
- `comvi check` reads messages with `@comvi/core`'s scanner. The `unbalancedTags` warning is replaced by a `syntax` error for a closing tag that closes nothing and an `unclosed tag` warning for a tag never closed. `--format json` is version 2.
- A param or tag named `ns`, `locale`, `markers`, `default`, `i18nKey`, `i18n-key`, `components`, `key`, `ref`, `ref_for`, `ref_key` or an `onVnode…` hook, and a tag with the name of a param of its message, are refused by `comvi typegen` and reported by `comvi check`. Rename the tag or the param.
- As a library, `@comvi/cli` exports `generate`, `watch`, their types, the wire schema types and `ComviConfig`. The CLI's internal classes (`ApiClient`, `TypeGenerator` and the others) are removed.

**New**

- `comvi typegen --from <dir>` generates from local JSON catalogs, and `--from .comvi/schema.json` from the schema file that `comvi pull` now writes when the key may read it (`--no-schema` skips it). Both work offline with no key. `--out` and `--source-locale` are new flags.
- `comvi check` reports a translation that writes a source plural as a plain parameter.

**Fixes**

- `comvi check` no longer warns `missing-category zero` when the message has `=0` and the locale's `zero` selects only 0, as in Arabic and Welsh.
- A large `check --format json` report piped to another program is no longer cut off.
- An answer with a `null` catalog no longer makes `comvi pull` overwrite a local file with `{}`; it exits 2 and changes nothing.
- The `comvi translate` enqueue waits up to 150 seconds by default (0.7: 30), so a slow enqueue the platform accepted is less often reported as a timeout.
- `comvi init --file-template` refuses a template that `pull` and `push` would refuse: it exits 4 and writes no config.
- `comvi init --force` keeps the `apiBaseUrl` of the file it replaces.
