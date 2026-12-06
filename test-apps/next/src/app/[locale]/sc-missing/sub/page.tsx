import { notFound } from "next/navigation";
import { getI18n } from "@/i18n/server";

export const dynamic = "force-dynamic";

export default async function MissingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await getI18n.bindServerHooks({ locale });
  notFound();
}
