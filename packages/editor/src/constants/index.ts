export const TAG_ATTRIBUTES = {
  textarea: ["placeholder"],
  input: ["placeholder", "alt", "title"],
  "input[type=button]": ["value"],
  "input[type=submit]": ["value"],
  "input[type=reset]": ["value"],
  img: ["alt"],
  option: ["label"],
  optgroup: ["label"],
  table: ["summary"],
  th: ["abbr"],
  td: ["abbr"],
  "*": ["aria-label", "aria-description", "aria-placeholder", "aria-valuetext", "title"],
};

export const IGNORED_NODES = ["script", "style"];
export const PROCESSED_TO_PARENT_NODES = ["option", "optgroup"];
export const EDITOR_UI_SHADOW_HOST_ATTRIBUTE = "data-comvi-editor-ui-shadow-host";
/** Marks the editor's own light-DOM nodes (highlight overlay, tooltip) so the watcher skips them. */
export const EDITOR_UI_ATTRIBUTE = "data-comvi-editor-ui";
/**
 * The namespace core names in a frame when the app chose none. The hover label, the key picker
 * and the modal header leave it unnamed.
 */
export const DEFAULT_NS = "default";
