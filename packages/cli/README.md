<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="420">
  </picture>
</p>

<h1 align="center">@comvi/cli</h1>

<p align="center">Generate the typed-keys declaration and check catalogs from the terminal. Pull translations from a Comvi project and push local changes to it.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/cli"><img src="https://img.shields.io/npm/v/@comvi/cli?color=blue" alt="npm"></a>
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/cli">Documentation</a> · <a href="https://comvi.io/docs/cli/typegen">comvi typegen</a> · <a href="https://github.com/comvi-io/comvi-js/tree/main/packages/cli">GitHub</a>
</p>

## What it does

- **Typed keys and params.** `comvi typegen` writes the declaration that types the keys and params
  of `t()`, from local JSON (`--from`) or from a Comvi project.
- **Catalog checks in CI.** `comvi check` compares every catalog with the source locale: missing
  keys, params that differ, plurals without `other`, syntax errors.
- **Sync with a Comvi project.** `comvi pull` downloads the translations, `comvi push` uploads
  local files, and `comvi translate` fills empty values with machine translation.
- **Exit codes CI can act on.** The same [codes](#exit-codes) for every command.

## Install

```bash
npm install -D @comvi/cli
# Node 22 or newer.
```

Run it as `npx comvi <command>` once it is a dev dependency, or as
`npx --package @comvi/cli comvi <command>` with nothing installed.

## Types and checks, offline

Run these in an app whose `package.json` lists a Comvi package in `dependencies` or
`devDependencies` (`@comvi/core` or the framework binding the app imports `t()` from), or set
`augment` in `.comvirc.json`: the declaration augments that package. With JSON catalogs in
`src/locales` (`<locale>.json` for the `default` namespace, `<ns>/<locale>.json` for the others),
the two commands need no account and no key:

```bash title="Terminal"
npx comvi typegen --from ./src/locales --source-locale en
npx comvi check --path ./src/locales --source en
```

By default `typegen --from` writes `src/types/i18n.d.ts` (`--out` or `outputPath` names another
file), the declaration that types the keys and params of `t()`. `check` compares the other
catalogs with the source locale. Errors in the catalogs exit `1`; invalid input, such as a source
locale with no catalog or an app that declares no Comvi package, exits `4`. [`@comvi/vite-plugin`](https://comvi.io/docs/i18n/plugins/vite-plugin) writes the
same declaration from a Vite app, byte for byte. Both commands are described under
[Commands](#commands).

## Authenticate

```bash title="Terminal"
export COMVI_API_KEY=comvi_xxxxxxxxxxxxxxxx
npx comvi init   # once: writes .comvirc.json, which pull needs
npx comvi pull
```

The commands that talk to the platform (`init`, `typegen`, `pull`, `push`, `translate`) read
`COMVI_API_KEY`. The key selects the project, so there is no project id to configure. Before each
of them the CLI loads the nearest `.env` file, walking up from the working directory and stopping
at the first `package.json`, so `COMVI_API_KEY=...` in `.env` works with no wrapper; a variable
already in the environment wins over the file. `comvi check` and `comvi typegen --from` work
offline and read no key. The key is never written to `.comvirc.json`, which you commit:
`comvi init --api-key` checks the key and prints how to set `COMVI_API_KEY`; keep `.env` out of git. A key you put in `.comvirc.json`
yourself as `apiKey` is still read (`COMVI_API_KEY` wins); do not commit that file then.

## Config file

```bash title="Terminal"
npx comvi init
```

A filled-in `.comvirc.json`:

```json title=".comvirc.json"
{
  "apiBaseUrl": "https://api.comvi.io",
  "outputPath": "src/types/i18n.d.ts",
  "sourceLocale": "en",
  "translationsPath": "./src/locales",
  "fileTemplate": "{namespace}/{languageTag}.json",
  "format": "json",
  "locales": ["en", "de"],
  "namespaces": ["common", "auth"],
  "push": { "forceMode": "ask" },
  "pull": { "emptyDir": false }
}
```

`comvi init` writes the file in the current directory with the defaults. It leaves out
`sourceLocale` (add it: `typegen --from` needs it when there are several locales, and `check`
assumes `en` without it) and `locales` and `namespaces`, which means all of them; add a filter by
hand. An existing file is replaced only with `--force`, which keeps its `apiBaseUrl` unless `-u` or
`COMVI_API_BASE_URL` names another; an address that is not usable is dropped with a warning. The key is
validated against a kept address only when it is the public API or a localhost one: for another, pass
`-u` to validate the key there. The file is looked up by walking up
from the working directory and stopping at the first `package.json`, so in a monorepo a command
run in `apps/web` does not inherit a config at the workspace root; point at it with
`--config ../../.comvirc.json`. Paths in the file (`translationsPath`, `outputPath`) are relative
to the file's directory, as is `.comvi/schema.json`, wherever the command starts; a path given as
a flag (`--path`, `--out`, `--from`) is relative to the working directory.

`apiBaseUrl` (a self-hosted platform; `COMVI_API_BASE_URL` overrides it) is where the API key is
sent: it must be `https:`, or `http:` to `localhost`, `127.0.0.1` or `[::1]`, with no user or
password in it. The `.env` the CLI loads counts as checkout content, like `.comvirc.json`. A key
from the shell goes to another origin than `https://api.comvi.io` (or this machine) only when that
origin comes from the shell too: an origin from `.comvirc.json` or `.env` alone is a configuration
error (exit 4) that says to set `COMVI_API_BASE_URL` in the shell or CI. A checkout file confirms
only a key from that same file; its origin is then named once on stderr.

## Commands

`comvi` moves translations between your repository and your Comvi project, fills missing values
with machine translation, validates local catalogs offline and generates the TypeScript
declaration that types `t()`, from the [Comvi platform](https://comvi.io) or from local JSON
(`--from`).

| Command                       | What it does                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------- |
| `comvi init`                  | Writes `.comvirc.json`.                                                            |
| `comvi pull`                  | Downloads the translations, and `.comvi/schema.json` when available and permitted. |
| `comvi push`                  | Uploads local JSON files to the project.                                           |
| `comvi check`                 | Compares local catalogs with the source locale, offline.                           |
| `comvi translate`             | Machine-translates the values the project is missing and writes them locally.      |
| `comvi typegen`               | Writes the `Catalogs` declaration from the project's schema.                       |
| `comvi typegen --from <path>` | The same from a directory of JSON catalogs or `.comvi/schema.json`, offline.       |
| `comvi typegen --watch`       | Generates once, then on every change: of the files, or of the project's schema.    |
| `comvi typegen --check`       | Writes nothing; exits `1` when the file on disk is outdated. For CI.               |

```bash title="Terminal"
npx comvi pull
npx comvi check --source en
npx comvi typegen --check
npx tsc --noEmit
```

With the default `fileTemplate`, `<locale>.json` holds the namespace named `default` and
`<ns>/<locale>.json` namespace `ns`, as the Comvi CDN publishes them and `typegen --from` reads
them: a project whose default namespace is called `common` keeps it in `common/<locale>.json`.
`default/<locale>.json` beside `<locale>.json` is the same catalog twice: every command refuses
it, and none writes it. When a root `<locale>.json` exists and the project has no namespace named
`default` (a tree an older CLI wrote for a renamed default namespace), `push` and `translate` exit
`4` and name the move, and `pull` leaves the file and prints the move.

`pull` writes flat files with dotted keys, in the existing file's indentation, line endings and
final newline (a new file takes those of the `sourceLocale` file, else two spaces and LF), and
`push` accepts either shape: nested objects are
flattened to dotted keys on push. Every leaf must be a string; a number, boolean, null or array
fails the push with exit code `4` and names the file and key, and so does a message with a syntax error or a
plural or selectordinal without `other` (`@comvi/core` would render its key), in `--dry-run` too; a `{x, number}` and a
never-closed tag are pushed. `push --force-mode` takes
`override`, `keep`, `ask` (the default) or `abort` for keys whose local value differs from the
project's.

`pull` also writes the project's typegen schema to `.comvi/schema.json` (what
`typegen --from .comvi/schema.json` reads offline), together with the catalogs: if either write
fails, both are put back as they were. It skips the file with a warning when the key lacks the
`schema:read` scope or the platform predates the schema route; the catalogs are pulled all the
same. `--no-schema` never asks for it.

`typegen` writes `outputPath` (or `--out`). The declaration augments `@comvi/core` when the
app's `package.json` declares it, otherwise the first framework binding it declares; the app is
the nearest directory with a `package.json` from where the command runs, not the config's
directory, so a workspace's shared config or `-c config/ci.json` does not change it (`augment` in
`.comvirc.json` names another module); every param a message uses is required in `t()`. With
`--from`, `sourceLocale` (or
`--source-locale`) picks the locale the types come from, matched as `check` matches it (`pt-BR`
reads `pt-br.json`); a directory with no catalog is an error, and the declaration stays as it was. A file whose content would not change
is not rewritten, and a second `--watch` of the same file waits while the first one writes.

`check` compares every other catalog with the source locale (`--source`, or `sourceLocale` in the
config, else `en`). Errors: a key missing or empty in a target, parameters or select branches that differ from the source, a plural without `other` or with a selector the locale does not have, tag names that differ where the source uses tags, a message with a syntax error (a closing tag that closes nothing, a select without `other`), which `@comvi/core` renders as its key, an argument type core does not format (`{x, number}`), a param or tag with a reserved name, and a name used both as a `{param}` and as a `<tag>` (`{n} <n>more</n>`) — these two in every locale, the source's and each target's own messages, keys the source lacks included, since the type generator refuses them. Warnings: a key the source does not have, a plural
category the locale has and the message omits (a translation that writes a source plural as a
plain `{count}` omits all of them; an exact selector `=0` writes out a category that selects 0
alone, as Arabic and Welsh `zero`, unless the plural has an `offset:`; not Latvian `zero`, which
selects 10–20 too), an opening tag that is never closed (core renders it
as text: `<br>` where `<br/>` was meant), and a translation equal to its source with
`--identical`. Errors exit `1`; warnings do too only with `--strict`; `--no-fail` exits `0`
either way, and `--format json` prints the report as JSON.

Reserved names are a portability rule: a message works the same through `t()` and `<T>`, so
`check` reports and `typegen` refuses a param or tag named like an option of `t()` (`ns`,
`locale`, `markers`, which never reach a message, and `default`, which is reserved), a
prop of `<T>` (`i18nKey`, `i18n-key` as Vue spells it, `components`) or what React and Vue take
from `<T>` for themselves (`key`, `ref`, `ref_for`, `ref_key`, `onVnode…` hooks). An app that
only calls `t()` is affected too: `t("k", { key: "K" })` renders `{key}`, but `<T>` could not.
Rename the param or tag.

## Machine translation

```bash title="Terminal"
npx comvi translate --dry-run
npx comvi translate --force-mode keep
```

`translate` pushes the local files, has the platform machine-translate every empty key × locale
pair and writes the results where the local files have none; a local value is never overwritten.
It writes files in the existing file's indentation and line endings; a new file takes the source
locale's.
`--max-keys` (default 1000) caps a run and `--dry-run` estimates the credits. The API key needs
the opt-in `mt:use` scope. Details and a CI recipe:
[comvi translate](https://comvi.io/docs/cli/translate).

## Exit codes

Every command uses the same codes, so CI can act on the code alone.

| Code | Meaning                                                                                                                                                                                                                                                                                                                                  | What to do              |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `0`  | Done                                                                                                                                                                                                                                                                                                                                     | —                       |
| `1`  | The command ran and found a problem: a conflict under `--force-mode abort`, outdated types under `typegen --check`, errors under `comvi check` (warnings too with `--strict`), a value `comvi translate` could not translate; also a local failure such as an unwritable file                                                            | Fix the content         |
| `2`  | The platform was unreachable, timed out, answered 5xx, 429 or another retryable status, or sent an unexpected response                                                                                                                                                                                                                   | Retry                   |
| `3`  | The API key was rejected, lacks access for the command, its project no longer exists, or the account reached a plan or credit limit                                                                                                                                                                                                      | Fix the key or the plan |
| `4`  | Invalid input: configuration, flags, an unreadable translation file, a locale the project does not have (or the key may not write), nothing to push, a message with a syntax error or a plural or selectordinal without `other`, `--force-mode ask` with conflicts and no terminal, a request the platform refused, a wrong `apiBaseUrl` | Fix the input           |

`comvi init` still writes the config and only warns when the key cannot be validated. A
`comvi translate` run that met several outcomes exits with the first of `3`, `4`, `1`, `2`: what
you must fix before what may pass by running again.

## Read next

- [Comvi CLI](https://comvi.io/docs/cli): environment variables, every config key, exit codes.
- [comvi typegen](https://comvi.io/docs/cli/typegen): flags, check and watch modes, the emitter.
- [comvi pull](https://comvi.io/docs/cli/pull) and [comvi push](https://comvi.io/docs/cli/push): file layout, filters, force modes.
- [comvi translate](https://comvi.io/docs/cli/translate): how a run works, credits, exit codes, the CI recipe.
- [Type safety](https://comvi.io/docs/i18n/type-safety): how the generated file reaches `t()`.
- [Limitations](https://comvi.io/docs/i18n/limitations): what the library does not do; the CLI has
  [no key extractor and no migration command](https://comvi.io/docs/i18n/limitations#no-extractor).

Coming from 0.7: every renamed or removed name is in [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## Contributing

Bug reports, docs fixes and pull requests are welcome.
[CONTRIBUTING.md](https://github.com/comvi-io/comvi-js/blob/main/CONTRIBUTING.md) explains the setup
and what CI checks.

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
