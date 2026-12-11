import { PathPage, pathMetadata } from "../../PathPage";

const KEY = "/p/artikel/help";
export const generateMetadata = pathMetadata(KEY);

export default function Page({ params }: { params: Promise<Record<string, string | string[]>> }) {
  return <PathPage page={KEY} params={params} />;
}
