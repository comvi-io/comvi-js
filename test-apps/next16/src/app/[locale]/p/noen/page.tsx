import { PathPage, pathMetadata } from "../PathPage";

/** `{ en: false }`: no URL in the default locale; `/p/noen` with no other source is a 404. */
const KEY = "/p/noen";
export const generateMetadata = pathMetadata(KEY);

export default function Page({ params }: { params: Promise<Record<string, string | string[]>> }) {
  return <PathPage page={KEY} params={params} />;
}
