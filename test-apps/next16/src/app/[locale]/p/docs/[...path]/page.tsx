import { PathPage, pathMetadata } from "../../PathPage";

const KEY = "/p/docs/[...path]";
export const generateMetadata = pathMetadata(KEY);

export default function Page({ params }: { params: Promise<Record<string, string | string[]>> }) {
  return <PathPage page={KEY} params={params} />;
}
