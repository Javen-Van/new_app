# Engineering System Design

The application keeps filesystem access in the Electron main process and exposes a narrow bridge to the renderer.

## Current Boundary

```text
Renderer -> Preload API -> Electron main process -> Local filesystem
```

The renderer only sends workspace-relative paths. The main process rejects absolute paths and path traversal attempts.

## Reliability Notes

- Keep unsaved editor state in memory.
- Confirm before discarding changes.
- Future production saves should use temp-file write plus rename.

## Security Notes

- `nodeIntegration` is off.
- `contextIsolation` is on.
- Markdown HTML is sanitized before preview rendering.

