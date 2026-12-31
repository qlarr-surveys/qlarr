# Android ↔ survey engine compatibility

- **Problem:** the backend processes designs with its engine (0.13.0); Android loads the output with its own pinned engine (0.12.0). No engine version is recorded or checked.
- **Effect:** older engines throw on unknown codes (`ReservedCode.kt:195`), which crashes Android on Start/Resume (the `relevant_value` break). Unknown fields are dropped without an error, so logic differs from the web.
- **Fix:** the engine writes a compatibility level into its output; Android keeps the old design and asks for an app update when the level is too new.
- **Also:** wrap Android's engine calls in error handling, and give Start a real error handler (`QlarrWebView.kt:319`).
- **Side issues:** resumed drafts upload the old `versionId`; a survey dropped from the offline list deletes its unsynced responses.
