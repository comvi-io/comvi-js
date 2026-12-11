import { PathPage, pathMetadata } from "../../PathPage";

const KEY = "/p/x/dyn";
export const generateMetadata = pathMetadata(KEY);

// Rendered per request (dynamic), for fix round C1.
export const dynamic = "force-dynamic";

export default function Page({ params }: { params: Promise<Record<string, string | string[]>> }) {
  return <PathPage page={KEY} params={params} />;
}
