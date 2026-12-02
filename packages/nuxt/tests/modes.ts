/**
 * Owner decision 02.12.2026: the fourth `localePrefix` mode is spelled `"prefix-and-default"`
 * (kebab-case, like `"as-needed"`); `"prefix_and_default"` is rejected. ONE constant for every
 * test: until the trunk merge brings the core's new spelling into the vendored copy, the tests
 * that build with it are red (the report lists them). Typed through `string` so the type check
 * holds on both sides of the merge.
 */
import type { LocalePrefixMode } from "../src/runtime/_vendor/locale-routing";

export const PREFIX_AND_DEFAULT = "prefix-and-default" as string as LocalePrefixMode;
