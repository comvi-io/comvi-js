import { getI18n } from "../../../i18n/server";
import { redirect } from "../../../i18n/navigation";

/**
 * Lot D2 fix round B1: `createGetI18n` and `createRedirect` in a Route Handler, the layer where
 * `next/navigation.js` failed `next build` under Turbopack.
 */
export async function GET(request: Request): Promise<Response> {
  if (new URL(request.url).searchParams.has("go"))
    return redirect({ href: "/p/about", locale: "de" });
  const { t } = await getI18n({ locale: "de" });
  return Response.json({ home: t("nav.home") });
}
