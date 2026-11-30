---
"@comvi/react": minor
---

Nested `<I18nHandover>`s on one instance: when their payloads arrive in one commit (a first load, a `router.refresh()`), the outer one is applied first and the inner one wins; alone, the later payload still wins. A nested handover's `null` slot over a catalog the instance (or the outer payload) already holds changes nothing, in the render, on the server and at commit; a top-level `null` still fails the pair.
