import { notFound } from "next/navigation";
import { LocaleParams } from "@comvi/next/navigation/extras";
import { EntrySwitcher } from "../../EntrySwitcher";
import { getEntry } from "../../entries";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const entry = await getEntry((await params).slug);
  if (!entry) notFound();
  return (
    <LocaleParams value={entry.slugs}>
      <h1 data-testid="entry-title">{entry.title}</h1>
      <EntrySwitcher id="body" />
    </LocaleParams>
  );
}
