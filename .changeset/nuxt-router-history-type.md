---
"@comvi/nuxt": patch
---

Two fixes for navigations that overlap in the browser:

- The locale cookie is written only by the navigation that chose it. Before, if a locale switch was interrupted while one of its page middleware was still running, the next navigation to finish wrote the interrupted switch's locale into the cookie. Under `localePrefix: "never"` the page could also show that locale.
- Back and Forward are recognised for the navigation they started. Before, another navigation could take the Back/Forward mark first. This happened when a forced push to the current URL ran while a Back was waiting in an app middleware: that push was read as Back/Forward. It also happened when an older switch finished during a Back: the Back was then read as an ordinary link. Under `as-needed` this could put the visitor on the wrong locale's root page.
