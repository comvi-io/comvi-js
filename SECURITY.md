# Security policy

## Reporting a vulnerability

Report a vulnerability privately through GitHub: open the repository's **Security** tab
([comvi-io/comvi-js](https://github.com/comvi-io/comvi-js/security)) and choose **Report a
vulnerability**. Do not open a public issue, discussion or pull request for it.

Say which package and version are affected, how to reproduce it, and what an attacker gains. You
will get an answer when the report has been read, and a fix or a decision for every confirmed
report.

## Supported versions

Security fixes go into the latest published release.

## Where the packages trust their input

- **Request headers.** The `@comvi/next` middleware and the `@comvi/nuxt` server middleware read
  the host from `Host`, and from `X-Forwarded-Host` only with `trustForwardedHost: true`: turn it on
  only behind a proxy that sets that header itself. The `Link` header (`alternateLinks`) is built
  from the configured `origin` or domains, never from a request header.
- **Headers the middleware sets.** A client's own `x-comvi-domain` and `x-comvi-locale` request
  headers are removed where the middleware runs. Where it does not (a path the matcher skips),
  they reach the server as the client sent them: the server provider takes `x-comvi-domain` only
  when it equals a configured domain's host (so it can select a configured domain, never supply
  another origin), and `getI18n()` takes `x-comvi-locale` only as one of the configured locales.
- **Cookies.** The locale cookie (`comvi_locale`) holds a locale code only; `localeCookie` sets
  its `domain`, `sameSite` and `secure` attributes.
- **API keys.** `api()` from the core and the CLI send a project API key; keep it on a server or a
  developer's machine, never in a browser bundle. The CLI sends it only to an `https:` base URL, or
  to `http:` on `localhost`, `127.0.0.1` or `[::1]`, and never writes it into `.comvirc.json`. The
  `.env` the CLI loads is treated as checkout content, like `.comvirc.json`. A key from the shell
  (or `comvi init --api-key`) goes to an origin other than `https://api.comvi.io` only when that
  origin comes from the shell (`COMVI_API_BASE_URL`) or `--api-url` too; an origin from a checkout
  file is accepted only for a key from that same file, and is named on stderr. Every other pair is
  refused, so a change to the repository cannot redirect a developer's key. The exception is this
  machine: `localhost`, `127.0.0.1` and `[::1]` take a key from any source.
- **Catalog text.** A message parameter always renders as text; markup comes only from the tags
  in a message, through a handler or `components` the app passes.
