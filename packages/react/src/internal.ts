/**
 * @comvi/react/internal — seams for `@comvi/next`, not for apps: no semver guarantee, and
 * nothing here is documented. `useOuterI18n()` reads the nearest provider without throwing,
 * so a nested server boundary can join its ancestor's instance.
 */
export { useOuterI18n } from "./binding";
export { useCommit } from "./handover";
