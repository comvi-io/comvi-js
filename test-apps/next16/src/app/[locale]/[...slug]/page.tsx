import { notFound } from "next/navigation";
import { PathPage, pathMetadata } from "../p/PathPage";

/**
 * A root catch-all, listed in `pathnames` with `{}` beside translated pages: it answers
 * `/catch/...` and leaves every other unknown path to Next's 404.
 */
const KEY = "/[...slug]";
export const generateMetadata = pathMetadata(KEY);

export default async function Page({ params }: { params: Promise<{ slug: string[] }> }) {
  if ((await params).slug[0] !== "catch") notFound();
  return <PathPage page={KEY} params={params} />;
}
