import { LocaleParams } from "@comvi/next/navigation/extras";
import { GuideSwitcher } from "../../GuideSwitcher";
import { getGuide } from "../../guides";

export default async function Page(props: { params: Promise<{ slug: string }> }) {
  const guide = await getGuide((await props.params).slug);
  return (
    <LocaleParams value={guide?.slugs}>
      <GuideSwitcher />
    </LocaleParams>
  );
}
