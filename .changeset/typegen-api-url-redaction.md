---
"@comvi/next": patch
"@comvi/nuxt": patch
"@comvi/vite-plugin": patch
---

Types from the platform: an `apiBaseUrl` with a query (a gateway token) or a fragment is named in error messages by origin and path only, and the request paths go into its path instead of after its query.
