// The opt-ins take effect only while mounted (`<CanonicalPath/>`, `<MapCookieRule/>`: each
// registers in an effect). A test file whose trees do not render one registers it for each test
// as a mounted one does, and unregisters after it.
import { afterEach, beforeEach } from "vitest";
import { canonicalReplace } from "../../src/routing/CanonicalPath";
import { mapCookieRule } from "../../src/client/MapCookieRule";
import { addCanonicalPath, addMapCookieRule } from "../../src/routing/context";

const registered = (add: () => () => void): void => {
  let off: (() => void) | undefined;
  beforeEach(() => {
    off = add();
  });
  afterEach(() => off?.());
};

/** `<CanonicalPath/>` mounted for every test of the file. */
export const withCanonicalPath = (): void => registered(() => addCanonicalPath(canonicalReplace));

/** `<MapCookieRule/>`'s rule mounted for every test of the file. */
export const withMapCookieRule = (): void => registered(() => addMapCookieRule(mapCookieRule));
