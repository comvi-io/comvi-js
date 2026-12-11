import { ref } from "vue";

// One name for the whole app: the greeting edits it, the Account page reads it.
const name = ref("Ada");

export function useVisitorName() {
  return name;
}
