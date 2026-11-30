---
"@comvi/react": minor
---

`<T>` renders a tag named like an `Object.prototype` member (`<toString>`, `<constructor>`) through its `components` entry when no prop of that name is passed, as Solid, Vue and Svelte do; before, React found the inherited member and rendered the tag's text.
