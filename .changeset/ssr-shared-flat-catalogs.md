---
"@comvi/core": patch
---

An instance created per request no longer walks every key of a catalog it shares with other instances. Each new instance used to flatten the same loaded or `messages` catalog again, which made `await i18n.ready` on a warm CDN store cost about as much as the request itself. Each instance is still told once about the keys a catalog leaves out. To change what a loaded or `messages` catalog says, pass a new object: an edited object that Comvi has already read is not read again. A catalog given to `i18n.add()` is read by its own instance when it is added, as in 0.8.0, and is not shared with other instances.
