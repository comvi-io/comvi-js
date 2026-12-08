declare global {
  namespace App {
    interface Locals {
      i18n?: import("@comvi/svelte").I18n;
    }
  }
}

export {};
