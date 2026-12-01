import { headers } from "next/headers";
import { redirect } from "@/i18n/navigation";

/** Lot D1: `createRedirect` to another domain's locale from a Server Action (the request's host). */
async function go() {
  "use server";
  const domain = (await headers()).get("host") ?? undefined;
  redirect({ href: "/p/about", locale: "fr", domain });
}

export default function Page() {
  return (
    <form action={go}>
      <button type="submit" data-testid="redirect-away">
        go
      </button>
    </form>
  );
}
