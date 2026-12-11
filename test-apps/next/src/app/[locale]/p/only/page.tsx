import { PathPage, pathMetadata } from "../PathPage";

/** `{ de: false }`: no German URL (`/de/p/only` is a 404), hreflang without de. */
const KEY = "/p/only";
export const generateMetadata = pathMetadata(KEY);

export default function Page({ params }: { params: Promise<Record<string, string | string[]>> }) {
  return <PathPage page={KEY} params={params} />;
}
