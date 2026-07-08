import { app, BrowserWindow, dialog, ipcMain, shell, type OpenDialogOptions } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import type {
  FileReadResult,
  FutureFeatureStatus,
  MarkdownFile,
  SaveResult,
  WorkspaceSnapshot
} from "../src/shared";

const markdownExtensions = new Set([".md", ".markdown", ".mdown", ".mkd"]);
const ignoredDirectories = new Set([
  ".git",
  "node_modules",
  "dist",
  "dist-electron",
  ".next",
  "coverage"
]);

let mainWindow: BrowserWindow | null = null;
let workspaceRoot: string | null = null;

if (process.env.ELECTRON_DISABLE_SANDBOX === "1") {
  app.commandLine.appendSwitch("no-sandbox");
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 620,
    title: "Local Markdown Workbench",
    backgroundColor: "#f6f4ef",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, "../../dist/index.html"));
  }
}

function assertWorkspaceRoot(): string {
  if (!workspaceRoot) {
    throw new Error("No folder is open.");
  }
  return workspaceRoot;
}

function resolveWorkspaceFile(relativePath: string): string {
  const root = path.resolve(assertWorkspaceRoot());
  if (path.isAbsolute(relativePath)) {
    throw new Error("Only workspace-relative file paths are allowed.");
  }

  const normalizedRelativePath = relativePath.split("/").join(path.sep);
  const absolutePath = path.resolve(root, normalizedRelativePath);
  const rootWithSeparator = root.endsWith(path.sep) ? root : `${root}${path.sep}`;

  if (absolutePath !== root && !absolutePath.startsWith(rootWithSeparator)) {
    throw new Error("The requested file is outside of the open folder.");
  }

  return absolutePath;
}

function toPortableRelativePath(root: string, absolutePath: string): string {
  return path.relative(root, absolutePath).split(path.sep).join("/");
}

async function scanMarkdownFiles(directory: string, root = directory): Promise<MarkdownFile[]> {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const nestedFiles = await Promise.all(
    entries.map(async (entry) => {
      const absolutePath = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        if (ignoredDirectories.has(entry.name)) {
          return [];
        }
        return scanMarkdownFiles(absolutePath, root);
      }

      if (!entry.isFile() || !markdownExtensions.has(path.extname(entry.name).toLowerCase())) {
        return [];
      }

      const stats = await fs.stat(absolutePath);
      const relativePath = toPortableRelativePath(root, absolutePath);

      return [
        {
          name: entry.name,
          relativePath,
          size: stats.size,
          updatedAt: stats.mtime.toISOString()
        }
      ];
    })
  );

  return nestedFiles.flat().sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

async function getWorkspaceSnapshot(): Promise<WorkspaceSnapshot> {
  const root = assertWorkspaceRoot();
  const files = await scanMarkdownFiles(root);

  return {
    rootName: path.basename(root),
    rootPath: root,
    files
  };
}

ipcMain.handle("workspace:open", async (): Promise<WorkspaceSnapshot | null> => {
  const dialogOptions: OpenDialogOptions = {
    properties: ["openDirectory"],
    title: "Open Markdown Folder"
  };
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, dialogOptions)
    : await dialog.showOpenDialog(dialogOptions);

  if (result.canceled || !result.filePaths[0]) {
    return null;
  }

  workspaceRoot = result.filePaths[0];
  return getWorkspaceSnapshot();
});

ipcMain.handle("workspace:list", async (): Promise<WorkspaceSnapshot> => {
  return getWorkspaceSnapshot();
});

ipcMain.handle("file:read", async (_event, relativePath: string): Promise<FileReadResult> => {
  const absolutePath = resolveWorkspaceFile(relativePath);
  const [content, stats] = await Promise.all([
    fs.readFile(absolutePath, "utf8"),
    fs.stat(absolutePath)
  ]);

  return {
    relativePath,
    content,
    size: stats.size,
    updatedAt: stats.mtime.toISOString()
  };
});

ipcMain.handle(
  "file:save",
  async (_event, relativePath: string, content: string): Promise<SaveResult> => {
    const absolutePath = resolveWorkspaceFile(relativePath);
    await fs.writeFile(absolutePath, content, "utf8");
    const stats = await fs.stat(absolutePath);

    return {
      relativePath,
      size: stats.size,
      updatedAt: stats.mtime.toISOString()
    };
  }
);

ipcMain.handle("future:rag-status", (): FutureFeatureStatus => {
  return {
    enabled: false,
    label: "Ask this folder",
    reason: "RAG is designed in DESIGN.md and intentionally stubbed for this MVP."
  };
});

ipcMain.handle("future:profile-status", (): FutureFeatureStatus => {
  return {
    enabled: false,
    label: "Profile insights",
    reason: "Document-based profiling is designed in DESIGN.md and intentionally stubbed."
  };
});

void app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
