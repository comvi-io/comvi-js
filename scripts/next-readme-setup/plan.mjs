/**
 * The pure half of `pnpm check:next-readme-setup` (review R2c B2, R5 F-NEXT): from
 * `packages/next/README.md` to the app a reader ends up with after its "Quick start" section, on a
 * new `create-next-app` project of Next.js 16. The fences are read with the snippet gate's
 * `extractFences`, so a fence the two gates disagree about cannot exist.
 */
import { extractFences } from "../docs-snippets/extract.mjs";

/** The section a reader follows from a new project to a running app. */
export const SECTION = "## Quick start";

/**
 * What `create-next-app@16 --ts --app --src-dir` writes that the Setup depends on (the default
 * config is `cacheComponents: true`); the dependencies come from the workspace stand
 * `test-apps/next16` (Next 16, React and `@comvi/next` as `npm install` gives them).
 */
export const SCAFFOLD = {
  "next.config.ts":
    'import type { NextConfig } from "next";\n\nconst nextConfig: NextConfig = {\n  cacheComponents: true,\n};\n\nexport default nextConfig;\n',
  "tsconfig.json": `${JSON.stringify(
    {
      compilerOptions: {
        target: "ES2017",
        lib: ["dom", "dom.iterable", "esnext"],
        allowJs: true,
        skipLibCheck: true,
        strict: true,
        noEmit: true,
        esModuleInterop: true,
        module: "esnext",
        moduleResolution: "bundler",
        resolveJsonModule: true,
        isolatedModules: true,
        jsx: "react-jsx",
        incremental: true,
        plugins: [{ name: "next" }],
        paths: { "@/*": ["./src/*"] },
      },
      include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
      exclude: ["node_modules"],
    },
    null,
    2,
  )}\n`,
  "src/app/layout.tsx":
    'export default function RootLayout({ children }: { children: React.ReactNode }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  );\n}\n',
  "src/app/page.tsx": "export default function Home() {\n  return <main>Scaffold</main>;\n}\n",
  "public/next.svg": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>\n',
};

/** The Next.js 15 file of a fence pair ("On Next.js 15 the same file is …"): not built on 16. */
const NEXT15_ONLY = new Set(["src/middleware.ts"]);

/** The Setup section's text: from its heading to the next `## ` heading. */
export function setupSection(readme) {
  const start = readme.indexOf(`\n${SECTION}\n`);
  if (start < 0) throw new Error(`README has no "${SECTION}" section`);
  const next = readme.indexOf("\n## ", start + SECTION.length + 2);
  return readme.slice(start + 1, next < 0 ? undefined : next + 1);
}

/**
 * The plan: the files the section writes (titled fences) and the files its Terminal fence
 * removes (`rm`). Every other Terminal line must be one this gate replaces with the stand
 * (`create-next-app`, `cd`, `npm install`), so a new instruction cannot go unexecuted.
 */
export function planSetup(readme) {
  const { fences, errors } = extractFences(setupSection(readme), "packages/next/README.md");
  if (errors.length) throw new Error(errors.map((e) => e.message ?? String(e)).join("\n"));
  const files = {};
  const removes = [];
  for (const fence of fences) {
    if (fence.title === "Terminal") {
      for (const line of fence.code.split("\n").map((l) => l.trim())) {
        if (line === "" || line.startsWith("#")) continue;
        const rm = line.match(/^rm ((?:[\w./[\]-]+ ?)+)$/);
        if (rm) removes.push(...rm[1].trim().split(/\s+/));
        else if (!/^(?:npx create-next-app@latest |cd |npm install )/.test(line))
          throw new Error(`Terminal line this gate does not know how to run: ${line}`);
      }
      continue;
    }
    if (!fence.title) continue;
    if (NEXT15_ONLY.has(fence.title)) continue;
    if (files[fence.title] !== undefined) throw new Error(`two fences write ${fence.title}`);
    files[fence.title] = `${fence.code}\n`;
  }
  return { files, removes };
}
