import { Suspense } from "react";
import { getI18n } from "@/i18n/server";

// A dynamic segment with no `generateStaticParams`: under Cache Components its `params` are
// request data, read inside `<Suspense>` (Next's rule, not Comvi's).
export default function Page(props: { params: Promise<{ locale: string; slug: string }> }) {
  return (
    <Suspense>
      <Post params={props.params} />
    </Suspense>
  );
}

async function Post(props: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await props.params;
  const { t } = await getI18n({ locale });
  return <h1 data-testid="post">{t("post", { slug })}</h1>;
}
