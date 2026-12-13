---
"@comvi/cli": patch
---

Fixes from the 2026-12-12 live QA of `comvi` against a platform:

- **`default/<locale>.json`.** With the default `fileTemplate`, readers take both `<locale>.json` and `default/<locale>.json` as the namespace named `default`, but `pull` and `translate` always wrote `<locale>.json` and then refused, naming an `<locale>.json` that did not exist. They now write to the file that holds the catalog; a new locale goes where the other locales of `default` are. A fresh tree still gets `<locale>.json`; both files at once are still refused.
- **`apiBaseUrl` ending with `/v1`.** A URL copied with `/v1` (`--api-url`, `apiBaseUrl`, `COMVI_API_BASE_URL`) sent every request to `/v1/v1/…` and failed with 404. A trailing `/v1` is dropped, and `comvi init` writes the URL without it.
- **Error messages say what to do.** An unreachable server names the URL the CLI tried and what to check; a rejected key (401) names the server and says to check `COMVI_API_KEY`; a 404 tells a missing project from a wrong `apiBaseUrl`; a push that got no answer says it may have been applied and that running it again is safe; a missing key says where to set and create one. A push refused because a key limited to some locales may not create a namespace says so and how to create it, instead of advising the `translations:write` scope. A translations path that does not exist, or is a file, is reported as such (exit `4`; a file used to give a raw `ENOTDIR` and exit `1`).
- **`comvi init` says why the key check failed.** It still writes `.comvirc.json` and exits `0` when the check fails, and now says whether the key was rejected, the server could not be reached or the URL looks wrong, repeated as the last line.
- **`comvi push --dry-run --force-mode abort`** exits `1` when the push would stop on a conflict, as the push itself does. A `push.forceMode: "abort"` from `.comvirc.json` keeps exit `0` and prints a warning instead.
