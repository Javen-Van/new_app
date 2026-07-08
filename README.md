# Local Markdown Workbench

A small local-first desktop app for browsing, rendering, editing, and saving Markdown files from a folder on disk.

## Features

- Open a local folder.
- Recursively list `.md`, `.markdown`, `.mdown`, and `.mkd` files.
- Read Markdown as rendered HTML.
- Edit Markdown source and save it back to disk.
- Track unsaved changes and support `Cmd/Ctrl + S`.
- Use the right panel as an AI chat placeholder for the future RAG workflow.

## Demo workspace

This repository includes a `demo/` folder with nested Markdown files for quick review.

```bash
pnpm dev
# In the app: Open Folder -> demo
```

The demo files cover headings, lists, blockquotes, code blocks, links, tables, nested folders, split view, and save behavior.

## Local development

Requires Node.js 20+ and pnpm.

```bash
pnpm install
pnpm dev
```

## Build and run

```bash
pnpm build
pnpm start
```

Or through Make:

```bash
make install
make dev
make smoke
```

## Docker verification

The container installs Electron's Linux runtime dependencies, builds the app, runs a smoke check, and starts the app with Xvfb.

```bash
make docker-build
make docker-run
```

## Windows validation

I validated the code path locally on macOS/Linux-style tooling. For Windows, I would add a CI matrix job that runs `pnpm install`, `pnpm build`, and `pnpm smoke` on `windows-latest`, then do one manual pass in a Windows VM to verify folder picker behavior, path handling, keyboard shortcuts, and save semantics.

## Security notes

The renderer never receives arbitrary filesystem write capability. It asks the Electron main process to operate on workspace-relative paths only, and the main process rejects absolute paths or paths that escape the selected folder. Markdown is sanitized before rendering to reduce local-document XSS risk.

## Known cuts

- No file creation, rename, delete, tabs, or full-text search.
- External file modification conflicts are handled by a simple unsaved-change confirmation, not a merge UI.
- RAG and document-based profiling are designed but intentionally not implemented for this MVP.
