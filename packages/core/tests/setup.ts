import { afterEach } from "vitest";
import { _resetDevWarnings } from "../src/errors";
import { _resetIntlCache } from "../src/compile/fmt";
import { _resetLocaleCache } from "../src/locale";

// Module-level state that outlives a test: the development dedupe set and the two
// content-addressed caches (Intl formatters, likely subtags).
afterEach(() => {
  _resetDevWarnings();
  _resetIntlCache();
  _resetLocaleCache();
});
