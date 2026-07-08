# Design Notes

## Product shape

The app is a local-first Markdown workbench. The first milestone should make folder selection, reading, editing, and saving feel dependable. The AI features should be added behind explicit privacy boundaries instead of being mixed into the core editor prematurely.

## Current MVP architecture

```text
React renderer
  - file list
  - Markdown preview
  - editor state
  - AI chat placeholder panel

Electron preload
  - narrow typed bridge
  - no Node integration in renderer

Electron main process
  - open folder dialog
  - recursive Markdown scan
  - workspace-relative file read/write
  - future AI status endpoints and integration boundary
```

The renderer only sends relative paths. The main process keeps the selected folder in memory and resolves all file operations under that root, rejecting absolute paths and path traversal.

## Target system architecture

![Target system architecture](flow_chart.png)

## Part 2: RAG over local documents

### Goals

- Answer questions using the selected folder's documents.
- Require explicit privacy consent before enabling RAG.
- Sync authorized local documents to a cloud backend for durable indexing and retrieval.
- Access basic user attributes only within granted consent scopes.
- Encrypt raw document data at rest.
- Provide citations back to source files and lines.
- Support incremental sync and re-indexing as files change.

### 1. Permission and user system

This subsystem is the privacy model and the hard prerequisite for RAG.

- `UserAccount`: identifies the user and owns cloud-side indexes.
- `ConsentManager`: records privacy agreement acceptance, policy version, timestamp, and granted scopes.
- `BasicInfoService`: retrieves optional account attributes such as age range, gender, locale, timezone, and role only when the user has granted the corresponding scope.
- `PermissionManager`: tracks which folders are authorized for sync and which paths are excluded.
- `RevocationFlow`: lets the user disconnect a folder, delete synced data, or disable RAG.
- `AuditLog`: records consent, sync, retrieval, and deletion events.

The app should not start document sync, embedding, retrieval, profile analysis, LLM calls, or optional basic attribute access until consent exists. Consent should be scoped, revocable, and versioned. Basic attributes should be minimized, preferably stored as coarse buckets such as `ageRange` instead of exact age, and always kept with source and consent provenance.

### 2. Data sync and indexing system

After the user authorizes RAG, the desktop app syncs selected local documents to the cloud backend.

- `DocumentScanner`: scans authorized Markdown files and watches adds, edits, deletes, and renames.
- `SyncClient`: uploads changed documents using file fingerprints: path, size, mtime, and content hash.
- `EncryptionLayer`: encrypts raw document content before storage. A production system should use envelope encryption with KMS-managed keys.
- `RawDocumentStore`: stores encrypted original documents in object storage.
- `MetadataDB`: stores file metadata, sync status, chunk metadata, source line ranges, and citation pointers.
- `MarkdownParser`: extracts frontmatter, headings, paragraphs, lists, tables, code blocks, links, and line ranges.
- `Chunker`: chunks by Markdown structure before falling back to token windows.
- `EmbeddingWorker`: generates embeddings for changed chunks only.
- `VectorDB`: stores chunk vectors and retrieval metadata.

Indexing flow:

1. Verify user consent and folder authorization.
2. Scan `.md`, `.markdown`, and optionally `.mdx` files.
3. Compute fingerprints and skip unchanged files.
4. Encrypt raw document content and write it to cloud storage.
5. Parse Markdown into structural blocks with heading paths and line ranges.
6. Chunk documents using headings as boundaries, targeting roughly 300-800 tokens with small overlap.
7. Persist chunk metadata, evidence pointers, and sync status in the metadata database.
8. Generate embeddings and write vectors to the vector database.
9. Delete or tombstone stale cloud records when files are deleted locally or consent is revoked.

### 3. Retrieval system

This subsystem turns a user question into ranked retrieval candidates.

- `QueryRewriter`: normalizes the question, expands aliases, and extracts filters such as folder, tag, file, and time range.
- `PermissionFilter`: guarantees retrieval only touches documents allowed by current user permissions and consent state.
- `Retriever`: performs vector recall from the vector database and lexical recall from a keyword or full-text index.
- `Ranker`: reranks results using semantic score, keyword match, recency, heading relevance, current document boost, and internal profile signals.

Retrieval flow:

1. Validate that the user has accepted the privacy agreement and has an active authorized index.
2. Rewrite the user question into retrieval queries and filters.
3. Apply permission filters before retrieval.
4. Run hybrid recall: vector top-k plus lexical top-k.
5. Rerank results with deterministic signals and, later, a dedicated reranker.
6. Return ranked candidate chunks and retrieval scores to the LLM system.

### 4. LLM system

This subsystem generates the final answer from retrieved context.

- `PromptBuilder`: builds prompts that require grounded answers, citations, and explicit uncertainty.
- `ContextManager`: controls token budgets, conversation history, profile hints, and retrieved evidence.
- `CitationResolver`: maps retrieved chunks back to source file paths, line ranges, and excerpts.
- `ContextAssembler`: deduplicates adjacent chunks and fits the final context into the LLM token budget.
- `LLMGateway`: abstracts model providers, request limits, retries, timeouts, and provider-specific formats.
- `AnswerGenerator`: generates the answer using only approved retrieved context.
- `CitationValidator`: checks that claims map back to retrieved evidence.
- `SafetyLayer`: handles sensitive content, prompt injection attempts inside documents, and cases where the answer is not supported.

Generation flow:

1. Receive ranked candidate chunks and retrieval scores from retrieval.
2. Resolve citation metadata and assemble the final context within the token budget.
3. Build a prompt that separates system instructions, user question, retrieved context, and citation rules.
4. Call the selected LLM provider.
5. Validate that the answer cites source chunks and refuses unsupported claims.
6. Return answer text, citation file paths, line ranges, excerpts, and retrieval trace metadata.

### 5. Evaluation system

This subsystem measures whether RAG quality is improving without weakening privacy or reliability.

- `EvaluationDataset`: stores curated test questions, expected source chunks, expected citation behavior, and redacted golden answers.
- `RetrievalEvaluator`: tracks recall quality with metrics such as Recall@K, MRR, and permission-filter failures.
- `AnswerEvaluator`: tracks citation coverage, unsupported claim rate, refusal correctness, and answer usefulness.
- `SystemEvaluator`: tracks sync latency, index freshness, query latency, LLM latency, and model cost.
- `PrivacyEvaluator`: tracks consent audit completeness, revocation success, deletion SLA, and raw-content logging violations.
- `FeedbackLoop`: turns user feedback and failed citations into future evaluation cases.

Evaluation flow:

1. Build a small golden dataset from approved documents and representative questions.
2. Run retrieval and answer generation against the dataset before release.
3. Compare quality, latency, cost, and privacy metrics against the previous baseline.
4. Block release when citation coverage drops, unsupported claims rise, permission filters fail, or deletion SLA is violated.

### Privacy and data lifecycle

Privacy is not a later add-on; it is the entry gate for the RAG system.

- No cloud sync until the user accepts the privacy agreement.
- Consent must be versioned and auditable.
- Users can revoke consent and request deletion of synced raw documents, metadata, embeddings, and profile-derived signals.
- Basic user attributes are optional, scope-bound, and removable with the same revocation flow.
- Raw documents are encrypted at rest.
- Vector and metadata stores should be tenant-isolated by user or workspace.
- Retrieval and LLM calls must enforce permission filters.
- Logs should avoid storing raw document content unless explicitly needed and protected.
- Internal profile intelligence can use indexed evidence and authorized basic attributes, but it must remain explainable, scope-bound, and deletable with its source documents or account provenance.

### MVP stub in this repo

`src/features/rag.ts` defines the future query and answer boundary. The current right panel is an AI chat placeholder: it accepts a question and returns a fixed "coming soon" response until consent, cloud sync, retrieval, and answer-generation pipelines are implemented.

## Part 3: Internal profile intelligence over documents

### Goal

Build an internal, evidence-backed personalization layer on top of the authorized RAG index and the permission system's basic user attributes. This is not a direct customer-facing feature and should not appear as a profile button. It supports query rewriting, retrieval ranking, answer personalization, terminology understanding, and future product analytics without pretending guesses are facts.

Part 3 can consume two kinds of signals:

- Declared or account-provided attributes from the Part 2 permission system, such as age range, gender, locale, timezone, and role, only when covered by consent.
- Derived document signals from the RAG index, such as industries, products, expertise areas, workflows, and recurring terminology.

Declared attributes and inferred signals should be treated differently. Account-provided attributes have account provenance, while inferred signals need document evidence, confidence, and deletion lineage.

### Profile schema

Each profile signal should include:

- `type`: demographic, industry, product, expertise, workflow, or term.
- `value`: the declared or inferred value.
- `source`: account_attribute, document_evidence, chat_feedback, or explicit_feedback.
- `confidence`: numeric confidence.
- `sensitivity`: standard, personal, or sensitive.
- `consentScope`: the permission scope that allows storing or using the signal.
- `evidenceCount`: number of supporting snippets.
- `evidence`: account provenance, explicit feedback, or source file, line range, excerpt, and reason.
- `sourceDocs`: files supporting the inference, empty for pure account attributes.
- `lastSeenAt`: newest evidence timestamp.
- `explanation`: short human-readable reason.
- `status`: inferred, confirmed, rejected, or stale.

### Extraction pipeline

1. Verify privacy consent and profile-analysis scope.
2. Load authorized basic attributes from the permission system with source provenance.
3. Reuse parsed chunks from the RAG index.
4. Collect user signals from documents, AI chat interactions, and explicit feedback.
5. Select high-signal chunks: headings, tags, summaries, repeated terms, and recent files.
6. Extract candidate facts with a local model or cloud model behind opt-in.
7. Merge candidates by normalized label, type, source, and consent scope.
8. Score confidence using recurrence, source diversity, recency, title/frontmatter weight, and user feedback.
9. Store every derived insight with evidence, not just a label.
10. Feed high-confidence signals back into retrieval ranking and query rewriting as explainable hints.

### Key risks

- Mistaking a customer's industry for the user's own industry.
- Overfitting answers to stale profile data.
- Uploading sensitive notes without clear consent.
- Keeping profile facts after source files are deleted.
- Presenting low-confidence guesses too strongly.
- Letting profile signals silently change answers without traceability.
- Overusing demographic attributes in ways that create biased or surprising personalization.
- Treating account attributes and inferred document signals as if they had the same reliability.

### MVP stub in this repo

`src/features/profile.ts` defines the internal signal collection and profile analysis boundary. The UI intentionally does not expose a profile button. The first real implementation should store evidence from day one, because retrofitting explainability later is expensive and easy to get wrong.

## Engineering plan

### Next increment

Add the cloud-backed RAG foundation:

- Privacy agreement and folder-level authorization flow.
- Basic user attribute scopes for optional fields such as age range, gender, locale, timezone, and role.
- Sync status model for pending, syncing, indexed, failed, and revoked files.
- Cloud metadata tables for files, chunks, evidence, sync jobs, and profile signals.
- Encrypted raw document storage with deletion workflow.
- Vector database integration for embedded chunks.
- A small evaluation dataset and release gate for retrieval quality, citation coverage, and privacy regressions.
- A small status indicator in the right AI panel.

### Validation

- Unit test path traversal rejection in the Electron main process.
- Unit test Markdown sanitization.
- Smoke test build artifacts.
- Verify that basic user attributes are inaccessible without the matching consent scope.
- Evaluate RAG with Recall@K, citation coverage, unsupported claim rate, and deletion SLA checks.
- Add CI for macOS, Windows, and Linux build/typecheck.
- Manually verify folder picker and save behavior on macOS and Windows.
