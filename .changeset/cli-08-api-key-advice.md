---
"@comvi/cli": patch
---

A missing API key no longer advises adding it to `.comvirc.json`, a file you commit: the error names the `COMVI_API_KEY` environment variable, or a `.env` file kept out of git.
