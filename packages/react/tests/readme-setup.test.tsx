/**
 * The README's Setup block, EXECUTED as written (release review R3, section 6: the README
 * walkers only type-check). The fence `src/main.tsx` is read from README.md, its one import of
 * `@comvi/react` pointed at this package's source, and run in the DOM a Vite app gives it
 * (`<div id="root">`): the button reads the greeting, and a click switches the locale.
 */
import fs from "node:fs";
import path from "node:path";
import { act, fireEvent } from "@testing-library/react";
import { afterAll, expect, it } from "vitest";

const README = fs.readFileSync(path.join(__dirname, "../README.md"), "utf8");
const DIR = path.join(__dirname, ".readme-setup");

afterAll(() => fs.rmSync(DIR, { recursive: true, force: true }));

it("the Setup's src/main.tsx renders the greeting and switches the locale on click", async () => {
  const fence = /```tsx title="src\/main\.tsx"[^\n]*\n([\s\S]*?)```/.exec(README)?.[1];
  expect(fence, "README has a src/main.tsx fence").toBeDefined();
  fs.mkdirSync(DIR, { recursive: true });
  const file = path.join(DIR, "main.tsx");
  fs.writeFileSync(file, fence!.replace(/from "@comvi\/react"/g, 'from "../../src"'));
  // What Vite's react-ts template's index.html gives the app.
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => {
    await import(/* @vite-ignore */ file);
  });
  const button = document.querySelector("#root button")!;
  expect(button.textContent).toBe("Hello, Alice!");
  await act(async () => {
    fireEvent.click(button);
  });
  expect(document.querySelector("#root button")!.textContent).toBe("Привіт, Alice!");
});
