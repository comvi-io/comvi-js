import { createSignal } from "solid-js";

// The greeting's `{name}`, shared by every page and edited in the Parameters card.
export const [name, setName] = createSignal("Ada");
