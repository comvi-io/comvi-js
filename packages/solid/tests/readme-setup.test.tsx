/**
 * The README's Quick start, EXECUTED as written: its two fences, `src/index.tsx` and
 * `src/App.tsx`, run in the DOM a Vite app gives them (`<div id="root">`, as create-vite's
 * solid-ts template writes it): the button reads the greeting, and a click switches the locale.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, expect, it } from "vitest";

const README = fs.readFileSync(path.join(__dirname, "../README.md"), "utf8");
const DIR = path.join(__dirname, ".readme-setup");

afterAll(() => fs.rmSync(DIR, { recursive: true, force: true }));

it("the Quick start's src/index.tsx and src/App.tsx render the greeting and switch the locale on click", async () => {
  const fence = (name: string) =>
    new RegExp('```tsx title="src/' + name.replace(".", "\\.") + '"[^\\n]*\\n([\\s\\S]*?)```').exec(
      README,
    )?.[1];
  const index = fence("index.tsx");
  const app = fence("App.tsx");
  expect(index, "README has a src/index.tsx fence").toBeDefined();
  expect(app, "README has a src/App.tsx fence").toBeDefined();
  fs.mkdirSync(DIR, { recursive: true });
  const file = path.join(DIR, "index.tsx");
  const local = (code: string) => code.replace(/from "@comvi\/solid"/g, 'from "../../src"');
  fs.writeFileSync(path.join(DIR, "App.tsx"), local(app!));
  fs.writeFileSync(file, local(index!));
  document.body.innerHTML = '<div id="root"></div>';
  await import(/* @vite-ignore */ file);
  const button = document.querySelector<HTMLButtonElement>("#root button")!;
  expect(button?.textContent).toBe("Hello, Alice!");
  button.click();
  await Promise.resolve();
  expect(document.querySelector("#root button")!.textContent).toBe("Привіт, Alice!");
});
