import { EntrySwitcher } from "../../EntrySwitcher";

/** Every other page: without this file Next keeps the slot's old content on a client navigation. */
export default function Page() {
  return <EntrySwitcher id="head" />;
}
