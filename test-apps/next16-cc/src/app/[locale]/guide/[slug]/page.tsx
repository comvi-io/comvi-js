import { notFound } from "next/navigation";
import { getGuide } from "../guides";

// `deploy` is not listed: rendered on its first request.
export function generateStaticParams() {
  return [
    { locale: "en", slug: "start" },
    { locale: "uk", slug: "pochatok" },
  ];
}

export default async function Page(props: { params: Promise<{ slug: string }> }) {
  const guide = await getGuide((await props.params).slug);
  if (!guide) notFound();
  return <h1 data-testid="guide">{guide.title}</h1>;
}
