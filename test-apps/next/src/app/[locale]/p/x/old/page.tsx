import { PathPage, pathMetadata } from "../../PathPage";

const KEY = "/p/x/old";
export const generateMetadata = pathMetadata(KEY);

// Prerendered (static), for fix round C1.
export function generateStaticParams() {
  return [{ locale: "de" }, { locale: "en" }];
}

export default function Page({ params }: { params: Promise<Record<string, string | string[]>> }) {
  return <PathPage page={KEY} params={params} />;
}
