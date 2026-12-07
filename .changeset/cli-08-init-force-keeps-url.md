---
"@comvi/cli": patch
---

`comvi init --force` keeps the `apiBaseUrl` of the file it replaces when neither `-u` nor `COMVI_API_BASE_URL` names one; it used to write `https://api.comvi.io` and validate the key there. As in every other command, a key is not sent to an address that comes from the file: `init` writes the config and says the key was not validated.
