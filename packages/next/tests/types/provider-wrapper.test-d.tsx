// An app's own component that wraps the root's `I18nProvider` types its props with the
// published names: `I18nProviderProps` (either provider), `ServerI18nProviderProps` (the
// request's instance) or `ClientI18nProviderProps` (any instance). Neither takes `routing`:
// the routed provider is `@comvi/next/navigation`'s (`RoutedI18nProviderProps`).
// `ComponentProps<typeof I18nProvider>` is the same union. `routing` does not compile on the
// root's provider, written out or spread; nor does the request's instance with `loading`.
import type { ComponentProps, ReactNode } from "react";
import {
  createI18n,
  defineRouting,
  I18nProvider,
  type ClientI18nProviderProps,
  type GetI18n,
  type I18nProviderProps,
  type ServerI18nProviderProps,
  type ServerInstance,
} from "@comvi/next";
import {
  I18nProvider as RoutedI18nProvider,
  type RoutedI18nProviderProps,
} from "@comvi/next/navigation";

declare const getI18n: GetI18n;
const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });
const browser = createI18n({ locale: "en" });

// An ordinary wrapper typed with the published union.
function Wrapper(props: I18nProviderProps & { note?: string }) {
  const { note, ...rest } = props;
  void note;
  return <I18nProvider {...rest} />;
}

// The named arms carry exactly their own keys (lot 0e item 11): a retired or the other
// provider's name is no key of them, so `Pick<…, "loading">` does not compile.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
export const serverKeys: Same<keyof ServerI18nProviderProps, "i18n" | "children"> = true;
export const routedKeys: Same<keyof RoutedI18nProviderProps, "i18n" | "routing" | "children"> =
  true;
// @ts-expect-error `routing` is no key of the root's server props
export type ServerRouting = Pick<ServerI18nProviderProps, "routing">;
export const clientKeys: Same<
  keyof ClientI18nProviderProps,
  "i18n" | "loading" | "suspense" | "children"
> = true;
// @ts-expect-error `loading` is no key of the server props
export type ServerLoading = Pick<ServerI18nProviderProps, "loading">;
// @ts-expect-error nor `suspense`
export type ServerSuspense = Pick<ServerI18nProviderProps, "suspense">;
// @ts-expect-error `routing` is no key of the client props
export type ClientRouting = Pick<ClientI18nProviderProps, "routing">;

// A wrapper typed with ComponentProps.
function ByComponentProps(props: ComponentProps<typeof I18nProvider>) {
  return <I18nProvider {...props} />;
}

function ServerWrapper(props: ServerI18nProviderProps) {
  return <I18nProvider {...props} />;
}

function ClientWrapper(props: ClientI18nProviderProps) {
  return <I18nProvider {...props} />;
}

// A helper that takes the request's instance, with the routed provider.
function withRouting(i18n: ServerInstance, children: ReactNode) {
  return (
    <RoutedI18nProvider i18n={i18n} routing={routing}>
      {children}
    </RoutedI18nProvider>
  );
}

function RoutedWrapper(props: RoutedI18nProviderProps) {
  return <RoutedI18nProvider {...props} />;
}

export async function Server() {
  const { i18n } = await getI18n({ locale: "en" });
  return (
    <>
      <Wrapper i18n={i18n} note="n">
        x
      </Wrapper>
      <ByComponentProps i18n={i18n}>x</ByComponentProps>
      <ServerWrapper i18n={i18n} />
      <RoutedWrapper i18n={i18n} routing={routing} />
      {/* @ts-expect-error the routed provider needs the routing */}
      <RoutedWrapper i18n={i18n} />
      {/* @ts-expect-error the server props take the request's instance, not a browser one */}
      <ServerWrapper i18n={browser} />
      {/* direct JSX */}
      <I18nProvider i18n={i18n}>x</I18nProvider>
      {/* @ts-expect-error the root's provider takes no `routing` (COMVI_ROUTED_PROVIDER) */}
      <I18nProvider i18n={i18n} routing={routing}>
        x
      </I18nProvider>
      {/* @ts-expect-error nor through a wrapper typed with the union */}
      <Wrapper i18n={i18n} routing={routing} />
      {/* @ts-expect-error the server provider takes no `loading`: no such prop of the server props */}
      <ServerWrapper i18n={i18n} loading="…" />
      {/* @ts-expect-error nor spread into the provider from an object typed with the server props */}
      <I18nProvider
        {...({ i18n, loading: "…" } as ServerI18nProviderProps & { loading: string })}
      />
      {/* @ts-expect-error nor `suspense`, through a wrapper typed with the union */}
      <Wrapper i18n={i18n} suspense />
      {/* @ts-expect-error nor through one typed with ComponentProps */}
      <ByComponentProps i18n={i18n} loading="…" />
      {withRouting(i18n, "x")}
    </>
  );
}

export function Client() {
  const spread = { i18n: browser, routing };
  return (
    <>
      <Wrapper i18n={browser}>x</Wrapper>
      <ByComponentProps i18n={browser}>x</ByComponentProps>
      <ClientWrapper i18n={browser} loading="…" />
      {/* @ts-expect-error a browser instance takes no routing (the client provider) */}
      <ClientWrapper i18n={browser} routing={routing} />
      {/* @ts-expect-error a browser instance with routing, spread: routing would be dropped */}
      <I18nProvider {...spread}>x</I18nProvider>
      {/* @ts-expect-error the same spread into a wrapper typed with the union */}
      <Wrapper {...spread}>x</Wrapper>
      {/* @ts-expect-error and into one typed with ComponentProps */}
      <ByComponentProps {...spread}>x</ByComponentProps>
      {/* @ts-expect-error direct JSX */}
      <I18nProvider i18n={browser} routing={routing}>
        x
      </I18nProvider>
    </>
  );
}
