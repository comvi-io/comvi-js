/**
 * The README's Quick start, EXECUTED as written (release review R3, section 6: the README
 * walkers only type-check). Its two fences, `src/main.tsx` and `src/App.tsx`, are read from
 * README.md, their imports of `@comvi/react` pointed at this package's source, and run in the DOM
 * a Vite app gives it (`<div id="root">`): the button reads the greeting, and a click switches
 * the locale.
 */
import fs from "node:fs";
import path from "node:path";
import { act, fireEvent } from "@testing-library/react";
import { afterAll, expect, it } from "vitest";

const README = fs.readFileSync(path.join(__dirname, "../README.md"), "utf8");
const DIR = path.join(__dirname, ".readme-setup");

afterAll(() => fs.rmSync(DIR, { recursive: true, force: true }));

it("the Quick start's src/main.tsx and src/App.tsx render the greeting and switch the locale on click", async () => {
  const fence = (name: string) =>
    new RegExp('```tsx title="src/' + name.replace(".", "\\.") + '"[^\\n]*\\n([\\s\\S]*?)```').exec(
      README,
    )?.[1];
  const main = fence("main.tsx");
  const app = fence("App.tsx");
  expect(main, "README has a src/main.tsx fence").toBeDefined();
  expect(app, "README has a src/App.tsx fence").toBeDefined();
  fs.mkdirSync(DIR, { recursive: true });
  const file = path.join(DIR, "main.tsx");
  const local = (code: string) => code.replace(/from "@comvi\/react"/g, 'from "../../src"');
  fs.writeFileSync(path.join(DIR, "App.tsx"), local(app!));
  fs.writeFileSync(file, local(main!));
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
