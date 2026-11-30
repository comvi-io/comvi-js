declare global {
  namespace App {
    interface Locals {
      /** This request's instance (`hooks.server.ts`). */
      i18n: import("@comvi/svelte").I18n;
    }
  }
}

export {};
