---
"@comvi/core": patch
---

An instance created per request no longer walks every key of a catalog it shares with other instances. Each new instance used to flatten the same loaded or `messages` catalog again, which made `await i18n.ready` on a warm CDN store cost about as much as the request itself. Each instance is still told once about the keys a catalog leaves out. To change what a catalog says, pass a new object to `add()` or `messages`: an edited object that Comvi has already read may not be read again. A catalog given to `i18n.add()` is not put in the shared cache, as in 0.8.0.
