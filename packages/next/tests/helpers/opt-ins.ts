// The opt-in takes effect only while mounted (`<MapCookieRule/>`: it registers in an effect). A
// test file whose trees do not render it registers it for each test as a mounted one does, and
// unregisters after it.
import { afterEach, beforeEach } from "vitest";
import { mapCookieRule } from "../../src/client/MapCookieRule";
import { addMapCookieRule } from "../../src/routing/context";

/** `<MapCookieRule/>`'s rule mounted for every test of the file. */
export const withMapCookieRule = (): void => {
  let off: (() => void) | undefined;
  beforeEach(() => {
    off = addMapCookieRule(mapCookieRule);
  });
  afterEach(() => off?.());
};
