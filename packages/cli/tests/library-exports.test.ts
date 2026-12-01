import { resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import * as library from "../src/index";

/**
 * `@comvi/cli` as a library is the typegen Node API and the types a caller needs with it:
 * `generate`, `watch`, their option and result types, the wire schema and `ComviConfig`.
 * The CLI's internals (its API client, config loader, sync, check, loggers and errors) are
 * not a contract. Every name the entry exports, values and types, is read by the checker.
 */
const ALLOWED = [
  "ComviConfig",
  "From",
  "GenerateMessage",
  "GenerateOptions",
  "GenerateResult",
  "ParamKind",
  // The error `WatchOptions.onFatal` hears for a refused key (a class: `instanceof` tells it apart).
  "PlatformError",
  "WatchOptions",
  "Watcher",
  "WireKey",
  "WireParam",
  "WireSchema",
  "generate",
  "watch",
];

describe("@comvi/cli as a library", () => {
  it("exports the typegen Node API and its types, nothing of the CLI's internals", () => {
    const entry = resolve(__dirname, "../src/index.ts");
    const program = ts.createProgram([entry], {
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ES2022,
    });
    const checker = program.getTypeChecker();
    const module = checker.getSymbolAtLocation(program.getSourceFile(entry)!)!;
    const names = checker
      .getExportsOfModule(module)
      .map((s) => s.getName())
      .sort();

    expect(names).toEqual([...ALLOWED].sort());
    expect(Object.keys(library).sort()).toEqual(["PlatformError", "generate", "watch"]);
  });
});
