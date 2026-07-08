# RAG Architecture Sketch

RAG is not implemented in the MVP, but the app leaves a clear extension boundary.

## Retrieval Flow

1. Parse Markdown into chunks.
2. Store metadata with file path and line ranges.
3. Embed chunks locally by default.
4. Run hybrid retrieval across vectors and full-text search.
5. Generate answers with citations.

```ts
type Citation = {
  filePath: string;
  startLine: number;
  endLine: number;
  excerpt: string;
};
```

## Privacy Rule

Cloud AI providers should be opt-in. If enabled, only selected excerpts should be sent, never full folders.

