// Inert `next/dist/api/navigation.react-server` (what Next aliases `next/navigation` to in its
// server layers; `createRedirect` of @comvi/next imports it). See package.json.
const unavailable = (name) => () => {
  throw new Error(
    `[bundler-matrix] next/dist/api/navigation.react-server ${name}() is a stub and must not be called`,
  );
};

export const redirect = unavailable("redirect");
export const permanentRedirect = unavailable("permanentRedirect");
export const notFound = unavailable("notFound");
