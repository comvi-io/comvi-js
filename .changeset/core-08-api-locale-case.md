---
"@comvi/core": patch
---

`api()` loads a locale the platform answers in another case: `locale: "pt-br"` renders the `pt-BR` catalog the platform returns. A key with the exact spelling wins; two keys that differ only in case, with neither spelled exactly, are refused with `[@comvi/core/cdn] pt-br/<ns> is not in the response: <url>`.
