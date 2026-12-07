import { writable } from "svelte/store";

// The greeting's `{name}`, shared by every page and edited in the Parameters card.
export const name = writable("Ada");
