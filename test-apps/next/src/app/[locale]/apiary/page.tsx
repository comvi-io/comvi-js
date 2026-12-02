import { PathPage, pathMetadata } from "../p/PathPage";

/**
 * A page whose first segment only starts with `api`: the documented matcher lets it through to
 * the middleware (which rewrites `/apiary` to the default locale's page); one that excluded every
 * path starting with `api` would leave it to Next as the locale "apiary", a 404.
 */
const KEY = "/apiary";
export const generateMetadata = pathMetadata(KEY);

export default function Page({ params }: { params: Promise<Record<string, string | string[]>> }) {
  return <PathPage page={KEY} params={params} />;
}
