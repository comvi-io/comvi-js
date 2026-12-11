// @refresh reload
import { getRequestEvent, useAssets } from "solid-js/web";
import { createHandler, StartServer } from "@solidjs/start/server";
import { handover } from "@comvi/solid";
import { fallbackLocale, i18nFor, localePath, locales } from "~/lib/i18n";

function requestLocale() {
  const first = new URL(getRequestEvent()!.request.url).pathname.split("/")[1] ?? "";
  return locales.includes(first) ? first : fallbackLocale;
}

// Runs once the page has rendered: its catalogs are in and its status is set.
function headTags() {
  const event = getRequestEvent()!;
  const i18n = event.locals.i18n;
  if (!i18n) return undefined;
  const data = JSON.stringify(handover(i18n)).replace(/</g, "\\u003c");

  const url = new URL(event.request.url);
  const first = url.pathname.split("/")[1] ?? "";
  // The path without its locale: "/uk/about" -> "/about".
  const path = locales.includes(first) ? url.pathname.slice(first.length + 1) || "/" : url.pathname;
  // An error page has no versions in other languages.
  const alternates = (event.response.status ?? 200) === 200;

  return (
    <>
      <script innerHTML={`window.__I18N__=${data}`} />
      {alternates &&
        [...locales, "x-default"].map((code) => (
          <link
            rel="alternate"
            hreflang={code}
            href={url.origin + localePath(code === "x-default" ? fallbackLocale : code, path)}
          />
        ))}
    </>
  );
}

export default createHandler(() => {
  useAssets(headTags);
  return (
    <StartServer
      document={({ assets, children, scripts }) => (
        <html lang={requestLocale()} dir={i18nFor(requestLocale()).dir}>
          <head>
            <meta charset="utf-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1" />
            {assets}
          </head>
          <body>
            <div id="app">{children}</div>
            {scripts}
          </body>
        </html>
      )}
    />
  );
});
