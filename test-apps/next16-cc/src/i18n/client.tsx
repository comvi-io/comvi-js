"use client";
import { I18nClientOptions, persist } from "@comvi/next";

export function ClientOptions({ children }: { children: React.ReactNode }) {
  return <I18nClientOptions plugins={[persist()]}>{children}</I18nClientOptions>;
}
