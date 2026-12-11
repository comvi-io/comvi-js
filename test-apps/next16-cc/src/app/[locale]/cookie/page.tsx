import { Suspense } from "react";
import { cookies } from "next/headers";
import { Link } from "@comvi/next/navigation";
import { getI18n } from "@/i18n/server";

// A page that reads cookies: request data, inside `<Suspense>` under Cache Components.
export default function Page(props: { params: Promise<{ locale: string }> }) {
  return (
    <main>
      <Suspense>
        <Visitor params={props.params} />
      </Suspense>
      <Link data-testid="item-link" href="/items/1">
        item
      </Link>
    </main>
  );
}

async function Visitor(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  const visits = (await cookies()).get("visits")?.value ?? "0";
  const { t } = await getI18n({ locale });
  return (
    <h1 data-testid="cookie" data-visits={visits}>
      {t("hi", { name: "Server" })}
    </h1>
  );
}
