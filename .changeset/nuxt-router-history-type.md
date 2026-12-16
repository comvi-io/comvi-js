---
"@comvi/nuxt": patch
---

Two fixes for navigations that overlap in the browser:

- The locale cookie is written by the navigation that chose it, or by the navigation that interrupted it if the page is left in that locale. Before, if a locale switch was interrupted while one of its page middleware was still running, the next navigation to finish wrote the interrupted switch's locale into the cookie. Under `localePrefix: "never"` the page could also show that locale.
- A Back or Forward that waits in an app middleware keeps its mark. Before, another navigation could take the Back/Forward mark first. This happened when a push or replace to the Back's URL ran while the Back was waiting in an app middleware: that push was read as Back/Forward. It also happened when an older switch finished during a Back: the Back was then read as an ordinary link. Under `as-needed` this could put the visitor on the wrong locale's root page. A push made while the Back is still paused in a component's leave guard, which runs before the app middleware, can still take the mark.
