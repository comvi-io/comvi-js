// Prints the code @intlify/message-compiler (installed) generates for the pipe-plural message,
// in the two shapes it can emit: baseCompile (what vue-i18n's runtime compiler produces in
// production) and compile (the code string @intlify/unplugin-vue-i18n inlines).
import * as mc from "@intlify/message-compiler";
import fs from "node:fs";
const msg = "no items | {n} item | {n} items";
const pkg = JSON.parse(
  fs.readFileSync(
    new URL("../../node_modules/@intlify/message-compiler/package.json", import.meta.url),
  ),
);
console.log(`node ${process.version} | @intlify/message-compiler ${pkg.version}`);
console.log(`exports: ${Object.keys(mc).join(", ")}`);
console.log(`message: ${JSON.stringify(msg)}\n`);
for (const [label, opts] of [
  ["baseCompile(msg, { mode: 'normal', jit: false })", { mode: "normal", jit: false }],
  ["baseCompile(msg, { mode: 'arrow' })", { mode: "arrow" }],
]) {
  const r = mc.baseCompile(msg, opts);
  console.log(`## ${label}\n${r.code}\n`);
}
// The AST shape: @intlify/unplugin-vue-i18n 11.2.9 defaults to jit: true, and
// @intlify/bundle-utils 11.2.9 generateResourceAst() then calls
// baseCompile(msg, { location: env === "development", minify: env === "production", jit: true })
// and inlines JSON.stringify(ast). Production env:
{
  const r = mc.baseCompile(msg, { location: false, minify: true, jit: true });
  console.log(
    `## baseCompile(msg, { location: false, minify: true, jit: true }).ast  (unplugin-vue-i18n 11.2.9 default, production)\n${JSON.stringify(r.ast)}\n`,
  );
}
