import { redirect } from "../../../i18n/navigation";

/**
 * Lot D2 C: `createRedirect` in a Server Component. `?force=en` builds the named switch's URL
 * (`forcePrefix`), which the middleware records and sends to the public URL.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ force?: string }>;
}) {
  const { force } = await searchParams;
  if (force === "en") return redirect({ href: "/p/about", locale: "en", forcePrefix: true });
  return redirect({ href: "/p/about", locale: "de" });
}
