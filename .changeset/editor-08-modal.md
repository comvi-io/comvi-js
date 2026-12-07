---
"@comvi/editor": minor
---

The edit modal names the key's namespace next to the key, as the hover label and the key picker do: `greeting (account)`; a key of the default namespace shows its key alone. One Escape closes the modal (or asks about unsaved edits) also while a help icon's tooltip is open or fading out; it took two presses. A save the platform refuses shows the platform's own message with the HTTP status instead of "Failed to save translation"; without one, a 401 says the platform no longer accepts the API key, a 403 that the key or its owner may not write there or the organization is read-only, and another status is named. A refusal prints one console line and no stack trace. On a right-to-left page the key line and the save shortcut keep their left-to-right order; before, they read "greeting.hello :Key" and "S TO SAVE⌘". A long key or namespace is cut with an ellipsis in the header (the full text is in its tooltip) and no longer pushes the header controls out.
