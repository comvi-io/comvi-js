import { PathPage, pathMetadata } from "../../PathPage";

const KEY = "/p/x/old";
export const generateMetadata = pathMetadata(KEY);

// Prerendered (static), for fix round C1; `uk` has the custom prefix `/ua` in the domains
// variant (review R2c B1: the static HTML of a custom-prefix locale).
export function generateStaticParams() {
  return [{ locale: "de" }, { locale: "en" }, { locale: "uk" }];
}

export default function Page({ params }: { params: Promise<Record<string, string | string[]>> }) {
  return <PathPage page={KEY} params={params} />;
}
