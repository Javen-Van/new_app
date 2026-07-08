import {
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Columns3,
  Edit3,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  Save,
  Send,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CSSProperties,
  FormEvent as ReactFormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  UIEvent as ReactUIEvent
} from "react";
import type { MarkdownFile, WorkspaceSnapshot } from "./shared";
import { highlightMarkdownSource, renderMarkdown } from "./lib/markdown";

const RIGHT_PANEL_DEFAULT_WIDTH = 280;
const RIGHT_PANEL_MIN_WIDTH = 240;
const RIGHT_PANEL_MAX_WIDTH = 460;
const RIGHT_PANEL_COLLAPSED_WIDTH = 56;
const AI_COMING_SOON_MESSAGE =
  "AI document chat is not ready yet. Coming soon: grounded answers over this folder with citations.";

type ViewMode = "preview" | "edit" | "split";
type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";
type AiMessage = {
  role: "assistant" | "user";
  content: string;
};
type FileTreeNode = FileTreeDirectoryNode | FileTreeFileNode;
type AppShellStyle = CSSProperties & {
  "--right-panel-width": string;
};

type FileTreeDirectoryNode = {
  type: "directory";
  key: string;
  name: string;
  children: FileTreeNode[];
};

type FileTreeFileNode = {
  type: "file";
  key: string;
  name: string;
  file: MarkdownFile;
};

function formatBytes(size: number): string {
  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function statusLabel(state: SaveState): string {
  switch (state) {
    case "dirty":
      return "Unsaved";
    case "saving":
      return "Saving";
    case "saved":
      return "Saved";
    case "error":
      return "Save failed";
    default:
      return "Ready";
  }
}

function compareTreeNodes(a: FileTreeNode, b: FileTreeNode): number {
  if (a.type !== b.type) {
    return a.type === "directory" ? -1 : 1;
  }
  return a.name.localeCompare(b.name);
}

function buildFileTree(files: MarkdownFile[]): FileTreeNode[] {
  const root: FileTreeDirectoryNode = {
    type: "directory",
    key: "",
    name: "",
    children: []
  };
  const directories = new Map<string, FileTreeDirectoryNode>([["", root]]);

  for (const file of files) {
    const segments = file.relativePath.split("/");
    let currentDirectory = root;

    for (let index = 0; index < segments.length - 1; index += 1) {
      const directoryPath = segments.slice(0, index + 1).join("/");
      let nextDirectory = directories.get(directoryPath);

      if (!nextDirectory) {
        nextDirectory = {
          type: "directory",
          key: directoryPath,
          name: segments[index],
          children: []
        };
        directories.set(directoryPath, nextDirectory);
        currentDirectory.children.push(nextDirectory);
      }

      currentDirectory = nextDirectory;
    }

    currentDirectory.children.push({
      type: "file",
      key: file.relativePath,
      name: file.name,
      file
    });
  }

  const sortChildren = (nodes: FileTreeNode[]) => {
    nodes.sort(compareTreeNodes);
    for (const node of nodes) {
      if (node.type === "directory") {
        sortChildren(node.children);
      }
    }
  };

  sortChildren(root.children);
  return root.children;
}

function getDirectoryKeys(files: MarkdownFile[]): Set<string> {
  const directoryKeys = new Set<string>();

  for (const file of files) {
    const segments = file.relativePath.split("/");
    const directorySegments: string[] = [];

    for (let index = 0; index < segments.length - 1; index += 1) {
      directorySegments.push(segments[index]);
      directoryKeys.add(directorySegments.join("/"));
    }
  }

  return directoryKeys;
}

function getParentDirectoryKeys(relativePath: string): string[] {
  const segments = relativePath.split("/");
  const directoryKeys: string[] = [];
  const directorySegments: string[] = [];

  for (let index = 0; index < segments.length - 1; index += 1) {
    directorySegments.push(segments[index]);
    directoryKeys.push(directorySegments.join("/"));
  }

  return directoryKeys;
}

export function App() {
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [files, setFiles] = useState<MarkdownFile[]>([]);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState("");
  const [persistedContent, setPersistedContent] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("preview");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [isFuturePanelCollapsed, setFuturePanelCollapsed] = useState(false);
  const [futurePanelWidth, setFuturePanelWidth] = useState(RIGHT_PANEL_DEFAULT_WIDTH);
  const [aiDraft, setAiDraft] = useState("");
  const [aiMessages, setAiMessages] = useState<AiMessage[]>([
    {
      role: "assistant",
      content:
        "Ask a question about this folder. This preview returns a placeholder until the local RAG index is implemented."
    }
  ]);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const editorHighlightRef = useRef<HTMLPreElement | null>(null);
  const previewRef = useRef<HTMLElement | null>(null);
  const isSyncingScrollRef = useRef(false);

  const selectedFile = files.find((file) => file.relativePath === selectedPath) ?? null;
  const fileTree = useMemo(() => buildFileTree(files), [files]);
  const isDirty = selectedPath !== null && draft !== persistedContent;
  const renderedMarkdown = useMemo(() => renderMarkdown(draft), [draft]);
  const highlightedMarkdown = useMemo(() => highlightMarkdownSource(draft), [draft]);
  const appShellStyle: AppShellStyle = {
    "--right-panel-width": `${isFuturePanelCollapsed ? RIGHT_PANEL_COLLAPSED_WIDTH : futurePanelWidth}px`
  };

  useEffect(() => {
    setSaveState((current) => {
      if (current === "saving" || current === "error") {
        return current;
      }
      return isDirty ? "dirty" : selectedPath ? "saved" : "idle";
    });
  }, [isDirty, selectedPath]);

  const confirmDiscard = useCallback(() => {
    if (!isDirty) {
      return true;
    }
    return window.confirm("Discard unsaved changes?");
  }, [isDirty]);

  const openFolder = useCallback(async () => {
    if (!confirmDiscard()) {
      return;
    }

    setError(null);
    try {
      const nextWorkspace = await window.localDocs.openFolder();
      if (!nextWorkspace) {
        return;
      }

      setWorkspace(nextWorkspace);
      setFiles(nextWorkspace.files);
      setExpandedFolders(getDirectoryKeys(nextWorkspace.files));
      setSelectedPath(null);
      setDraft("");
      setPersistedContent("");
      setSaveState("idle");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to open folder.");
    }
  }, [confirmDiscard]);

  const refreshFolder = useCallback(async () => {
    setError(null);
    try {
      const nextWorkspace = await window.localDocs.refreshFolder();
      setWorkspace(nextWorkspace);
      setFiles(nextWorkspace.files);
      if (selectedPath) {
        setExpandedFolders((current) => {
          const next = new Set(current);
          for (const key of getParentDirectoryKeys(selectedPath)) {
            next.add(key);
          }
          return next;
        });
      }
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to refresh folder.");
    }
  }, [selectedPath]);

  const selectFile = useCallback(
    async (file: MarkdownFile) => {
      if (file.relativePath === selectedPath) {
        return;
      }

      if (!confirmDiscard()) {
        return;
      }

      setError(null);
      try {
        const result = await window.localDocs.readFile(file.relativePath);
        setSelectedPath(result.relativePath);
        setExpandedFolders((current) => {
          const next = new Set(current);
          for (const key of getParentDirectoryKeys(result.relativePath)) {
            next.add(key);
          }
          return next;
        });
        setDraft(result.content);
        setPersistedContent(result.content);
        setSaveState("saved");
        setViewMode("preview");
      } catch (nextError) {
        setError(nextError instanceof Error ? nextError.message : "Unable to read file.");
      }
    },
    [confirmDiscard, selectedPath]
  );

  const saveFile = useCallback(async () => {
    if (!selectedPath || !isDirty) {
      return;
    }

    setSaveState("saving");
    setError(null);
    try {
      await window.localDocs.saveFile(selectedPath, draft);
      setPersistedContent(draft);
      setSaveState("saved");
      void refreshFolder();
    } catch (nextError) {
      setSaveState("error");
      setError(nextError instanceof Error ? nextError.message : "Unable to save file.");
    }
  }, [draft, isDirty, refreshFolder, selectedPath]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveFile();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [saveFile]);

  const toggleFolder = useCallback((directoryPath: string) => {
    setExpandedFolders((current) => {
      const next = new Set(current);
      if (next.has(directoryPath)) {
        next.delete(directoryPath);
      } else {
        next.add(directoryPath);
      }
      return next;
    });
  }, []);

  const startFuturePanelResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (isFuturePanelCollapsed) {
        return;
      }

      event.preventDefault();
      const resizeHandle = event.currentTarget;
      resizeHandle.setPointerCapture(event.pointerId);

      const startX = event.clientX;
      const startWidth = futurePanelWidth;

      const handlePointerMove = (moveEvent: PointerEvent) => {
        const nextWidth = startWidth + startX - moveEvent.clientX;
        setFuturePanelWidth(
          Math.min(RIGHT_PANEL_MAX_WIDTH, Math.max(RIGHT_PANEL_MIN_WIDTH, nextWidth))
        );
      };

      const stopResize = (endEvent?: PointerEvent) => {
        if (endEvent && resizeHandle.hasPointerCapture(endEvent.pointerId)) {
          resizeHandle.releasePointerCapture(endEvent.pointerId);
        }
        document.body.classList.remove("resizing-right-panel");
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", stopResize);
        window.removeEventListener("pointercancel", stopResize);
      };

      document.body.classList.add("resizing-right-panel");
      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", stopResize, { once: true });
      window.addEventListener("pointercancel", stopResize, { once: true });
    },
    [futurePanelWidth, isFuturePanelCollapsed]
  );

  const resizeFuturePanelWithKeyboard = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
        return;
      }

      event.preventDefault();
      setFuturePanelWidth((current) => {
        const delta = event.shiftKey ? 24 : 12;
        const nextWidth = event.key === "ArrowLeft" ? current + delta : current - delta;
        return Math.min(RIGHT_PANEL_MAX_WIDTH, Math.max(RIGHT_PANEL_MIN_WIDTH, nextWidth));
      });
    },
    []
  );

  const submitAiQuestion = useCallback(
    (event: ReactFormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const question = aiDraft.trim();

      if (!question) {
        return;
      }

      setAiMessages((current) => [
        ...current,
        { role: "user", content: question },
        { role: "assistant", content: AI_COMING_SOON_MESSAGE }
      ]);
      setAiDraft("");
    },
    [aiDraft]
  );

  const syncEditorHighlightScroll = useCallback((editor: HTMLTextAreaElement) => {
    if (!editorHighlightRef.current) {
      return;
    }

    editorHighlightRef.current.scrollTop = editor.scrollTop;
    editorHighlightRef.current.scrollLeft = editor.scrollLeft;
  }, []);

  const syncScrollRatio = useCallback((source: HTMLElement, target: HTMLElement) => {
    const sourceScrollable = source.scrollHeight - source.clientHeight;
    const targetScrollable = target.scrollHeight - target.clientHeight;
    const ratio = sourceScrollable > 0 ? source.scrollTop / sourceScrollable : 0;

    target.scrollTop = targetScrollable > 0 ? ratio * targetScrollable : 0;
  }, []);

  const runScrollSync = useCallback((sync: () => void) => {
    if (isSyncingScrollRef.current) {
      return;
    }

    isSyncingScrollRef.current = true;
    sync();
    window.requestAnimationFrame(() => {
      isSyncingScrollRef.current = false;
    });
  }, []);

  const handleEditorScroll = useCallback(
    (event: ReactUIEvent<HTMLTextAreaElement>) => {
      const editor = event.currentTarget;
      syncEditorHighlightScroll(editor);

      if (viewMode !== "split" || !previewRef.current) {
        return;
      }

      runScrollSync(() => syncScrollRatio(editor, previewRef.current!));
    },
    [runScrollSync, syncEditorHighlightScroll, syncScrollRatio, viewMode]
  );

  const handlePreviewScroll = useCallback(
    (event: ReactUIEvent<HTMLElement>) => {
      if (viewMode !== "split" || !editorRef.current) {
        return;
      }

      runScrollSync(() => {
        syncScrollRatio(event.currentTarget, editorRef.current!);
        syncEditorHighlightScroll(editorRef.current!);
      });
    },
    [runScrollSync, syncEditorHighlightScroll, syncScrollRatio, viewMode]
  );

  useEffect(() => {
    if (editorRef.current) {
      syncEditorHighlightScroll(editorRef.current);
    }

    if (viewMode === "split" && editorRef.current && previewRef.current) {
      syncScrollRatio(editorRef.current, previewRef.current);
    }
  }, [draft, syncEditorHighlightScroll, syncScrollRatio, viewMode]);

  const renderTreeNode = (node: FileTreeNode, depth: number) => {
    const style = { "--tree-depth": depth } as CSSProperties;

    if (node.type === "directory") {
      const isExpanded = expandedFolders.has(node.key);

      return (
        <div className="tree-node" key={node.key}>
          <button
            type="button"
            className="tree-row tree-folder"
            onClick={() => toggleFolder(node.key)}
            style={style}
            role="treeitem"
            aria-expanded={isExpanded}
            title={node.key}
          >
            {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            {isExpanded ? <FolderOpen size={16} /> : <Folder size={16} />}
            <span>
              <strong>{node.name}</strong>
              <small>{node.children.length === 1 ? "1 item" : `${node.children.length} items`}</small>
            </span>
          </button>
          {isExpanded ? (
            <div role="group">
              {node.children.map((childNode) => renderTreeNode(childNode, depth + 1))}
            </div>
          ) : null}
        </div>
      );
    }

    return (
      <button
        type="button"
        key={node.key}
        className={`tree-row tree-file ${node.file.relativePath === selectedPath ? "selected" : ""}`}
        onClick={() => void selectFile(node.file)}
        style={style}
        role="treeitem"
        aria-selected={node.file.relativePath === selectedPath}
        title={node.file.relativePath}
      >
        <span className="tree-spacer" aria-hidden="true" />
        <FileText size={16} />
        <span>
          <strong>{node.name}</strong>
          <small>{formatBytes(node.file.size)}</small>
        </span>
      </button>
    );
  };

  return (
    <main
      className={`app-shell ${isFuturePanelCollapsed ? "right-panel-collapsed" : ""}`}
      style={appShellStyle}
    >
      <aside className="sidebar" aria-label="Workspace files">
        <div className="brand-row">
          <div className="brand-mark" aria-hidden="true">
            <BookOpen size={20} />
          </div>
          <div>
            <h1>Markdown Workbench</h1>
            <p>{workspace?.rootName ?? "No folder open"}</p>
          </div>
        </div>

        <div className="sidebar-actions">
          <button type="button" className="primary-button" onClick={openFolder}>
            <FolderOpen size={17} />
            Open Folder
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={refreshFolder}
            disabled={!workspace}
            aria-label="Refresh files"
            title="Refresh files"
          >
            <RefreshCw size={17} />
          </button>
        </div>

        <div className="file-list" role="tree" aria-label="Markdown files">
          {workspace && files.length === 0 ? (
            <div className="empty-list">No Markdown files</div>
          ) : null}

          {!workspace ? <div className="empty-list">Choose a folder</div> : null}

          {fileTree.map((node) => renderTreeNode(node, 0))}
        </div>
      </aside>

      <section className="workspace-pane">
        <header className="topbar">
          <div className="document-heading">
            <p>{selectedFile?.relativePath ?? "Workspace"}</p>
            <h2>{selectedFile?.name ?? "Open a folder to begin"}</h2>
          </div>

          <div className="toolbar" aria-label="Document controls">
            <div className={`save-status ${saveState}`}>
              {saveState === "saving" ? <Loader2 size={15} className="spin" /> : <Check size={15} />}
              {statusLabel(saveState)}
            </div>

            <div className="segmented-control" aria-label="View mode">
              <button
                type="button"
                className={viewMode === "preview" ? "active" : ""}
                onClick={() => setViewMode("preview")}
                disabled={!selectedFile}
                title="Preview"
              >
                <Eye size={16} />
              </button>
              <button
                type="button"
                className={viewMode === "edit" ? "active" : ""}
                onClick={() => setViewMode("edit")}
                disabled={!selectedFile}
                title="Edit"
              >
                <Edit3 size={16} />
              </button>
              <button
                type="button"
                className={viewMode === "split" ? "active" : ""}
                onClick={() => setViewMode("split")}
                disabled={!selectedFile}
                title="Split view"
              >
                <Columns3 size={16} />
              </button>
            </div>

            <button
              type="button"
              className="toolbar-button"
              onClick={() => void saveFile()}
              disabled={!isDirty || saveState === "saving"}
            >
              <Save size={16} />
              Save
            </button>
          </div>
        </header>

        {error ? (
          <div className="error-strip" role="alert">
            {error}
          </div>
        ) : null}

        <div className={`editor-grid mode-${viewMode}`}>
          {!selectedFile ? (
            <div className="empty-workspace">
              <Sparkles size={22} />
              <h3>{workspace ? "Select a Markdown file" : "Open a local folder"}</h3>
            </div>
          ) : null}

          {selectedFile && viewMode !== "preview" ? (
            <div className="markdown-editor-shell">
              <pre
                ref={editorHighlightRef}
                className="markdown-editor-highlight"
                aria-hidden="true"
                dangerouslySetInnerHTML={{ __html: highlightedMarkdown }}
              />
              <textarea
                ref={editorRef}
                className="markdown-editor"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onScroll={handleEditorScroll}
                spellCheck="false"
                aria-label="Markdown source"
              />
            </div>
          ) : null}

          {selectedFile && viewMode !== "edit" ? (
            <article
              ref={previewRef}
              className="markdown-preview"
              onScroll={handlePreviewScroll}
              dangerouslySetInnerHTML={{ __html: renderedMarkdown }}
            />
          ) : null}
        </div>
      </section>

      <aside
        className={`future-panel ${isFuturePanelCollapsed ? "collapsed" : ""}`}
        aria-label="Planned AI features"
      >
        {!isFuturePanelCollapsed ? (
          <div
            className="future-panel-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize right panel"
            aria-valuemin={RIGHT_PANEL_MIN_WIDTH}
            aria-valuemax={RIGHT_PANEL_MAX_WIDTH}
            aria-valuenow={futurePanelWidth}
            tabIndex={0}
            onPointerDown={startFuturePanelResize}
            onKeyDown={resizeFuturePanelWithKeyboard}
          />
        ) : null}

        <div className="future-panel-header">
          <div className="future-panel-heading">
            <Bot size={17} />
            <span className="future-panel-title">AI Chat</span>
          </div>
          <button
            type="button"
            className="icon-button panel-toggle"
            onClick={() => setFuturePanelCollapsed((current) => !current)}
            aria-label={isFuturePanelCollapsed ? "Expand right panel" : "Collapse right panel"}
            title={isFuturePanelCollapsed ? "Expand right panel" : "Collapse right panel"}
          >
            {isFuturePanelCollapsed ? <PanelRightOpen size={17} /> : <PanelRightClose size={17} />}
          </button>
        </div>

        {!isFuturePanelCollapsed ? (
          <div className="ai-chat-window" aria-label="AI chat placeholder">
            <div className="ai-chat-messages" aria-live="polite">
              {aiMessages.map((message, index) => (
                <div className={`ai-message ${message.role}`} key={`${message.role}-${index}`}>
                  {message.content}
                </div>
              ))}
            </div>
            <form className="ai-chat-form" onSubmit={submitAiQuestion}>
              <input
                className="ai-chat-input"
                value={aiDraft}
                onChange={(event) => setAiDraft(event.target.value)}
                placeholder="Ask this folder..."
                aria-label="AI question"
              />
              <button type="submit" className="ai-send-button" aria-label="Send question">
                <Send size={16} />
              </button>
            </form>
          </div>
        ) : null}
      </aside>
    </main>
  );
}
