/**
 * The README's Setup block, EXECUTED as written, in the DOM a Vite app gives it
 * (`<div id="root">`, as create-vite's solid-ts template writes it): the button reads the
 * greeting, and a click switches the locale.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, expect, it } from "vitest";

const README = fs.readFileSync(path.join(__dirname, "../README.md"), "utf8");
const DIR = path.join(__dirname, ".readme-setup");

afterAll(() => fs.rmSync(DIR, { recursive: true, force: true }));

it("the Setup's src/index.tsx renders the greeting and switches the locale on click", async () => {
  const fence = /```tsx title="src\/index\.tsx"[^\n]*\n([\s\S]*?)```/.exec(README)?.[1];
  expect(fence, "README has a src/index.tsx fence").toBeDefined();
  fs.mkdirSync(DIR, { recursive: true });
  const file = path.join(DIR, "index.tsx");
  fs.writeFileSync(file, fence!.replace(/from "@comvi\/solid"/g, 'from "../../src"'));
  document.body.innerHTML = '<div id="root"></div>';
  await import(/* @vite-ignore */ file);
  const button = document.querySelector<HTMLButtonElement>("#root button")!;
  expect(button?.textContent).toBe("Hello, Alice!");
  button.click();
  await Promise.resolve();
  expect(document.querySelector("#root button")!.textContent).toBe("Привіт, Alice!");
});
