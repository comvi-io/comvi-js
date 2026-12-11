import { redirect } from "../../../../i18n/navigation";

/** Lot D2 C: `createRedirect` in a Server Action. */
async function go() {
  "use server";
  redirect({ href: "/p/about", locale: "de" });
}

export default function Page() {
  return (
    <form action={go}>
      <button type="submit" data-testid="redirect-action">
        go
      </button>
    </form>
  );
}
