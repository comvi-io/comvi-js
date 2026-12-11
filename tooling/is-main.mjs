// Whether the module at `importMetaUrl` is the script Node was started with. Compared through
// `realpathSync` on both sides: started through a symlinked path (`node_modules/.bin`, a linked
// checkout), `process.argv[1]` is the link while `import.meta.url` is the target, and a plain
// comparison made the script a silent no-op that exits 0.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function isMain(importMetaUrl) {
  const started = process.argv[1];
  if (!started) return false;
  try {
    return realpathSync(started) === realpathSync(fileURLToPath(importMetaUrl));
  } catch {
    return false;
  }
}
