import { LocaleParams } from "@comvi/next/navigation/extras";
import { EntrySwitcher } from "../../../EntrySwitcher";
import { getEntry } from "../../../entries";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const entry = await getEntry((await params).slug);
  return (
    <LocaleParams value={entry?.slugs}>
      <EntrySwitcher id="head" />
    </LocaleParams>
  );
}
