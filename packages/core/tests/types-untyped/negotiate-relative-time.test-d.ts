/**
 * `negotiate()` with a fallback string returns a `string`, and `formatRelativeTime`'s `now`
 * takes a `Date` as well as epoch ms (the runtime coerces both). Checked by
 * `tsc -p tsconfig.tests.json` (`pnpm typecheck`): an unused `@ts-expect-error` fails the check.
 */
import { formatRelativeTime } from "../../src/format";
import type { I18n } from "../../src/instance";
import { negotiate } from "../../src/locale";

export function negotiated(): string[] {
  const picked: string = negotiate(["de-AT"], ["en", "de"], "en");
  const fromOne: string = negotiate("de-AT", ["en", "de"], "en");
  // @ts-expect-error without a fallback nothing may match
  const none: string = negotiate(["fr"], ["en", "de"]);
  const maybe: string | undefined = negotiate(["fr"], ["en", "de"]);
  return [picked, fromOne, none, maybe ?? ""];
}

export function relative(i18n: I18n): string[] {
  return [
    formatRelativeTime(i18n, Date.UTC(2026, 0, 2), { now: new Date(Date.UTC(2026, 0, 1)) }),
    formatRelativeTime(i18n, new Date(), { now: Date.UTC(2026, 0, 1), numeric: "always" }),
  ];
}
