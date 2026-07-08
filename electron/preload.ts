import { contextBridge, ipcRenderer } from "electron";
import type {
  FileReadResult,
  FutureFeatureStatus,
  SaveResult,
  WorkspaceSnapshot
} from "../src/shared";

const localDocsApi = {
  openFolder: (): Promise<WorkspaceSnapshot | null> => ipcRenderer.invoke("workspace:open"),
  refreshFolder: (): Promise<WorkspaceSnapshot> => ipcRenderer.invoke("workspace:list"),
  readFile: (relativePath: string): Promise<FileReadResult> =>
    ipcRenderer.invoke("file:read", relativePath),
  saveFile: (relativePath: string, content: string): Promise<SaveResult> =>
    ipcRenderer.invoke("file:save", relativePath, content),
  getRagStatus: (): Promise<FutureFeatureStatus> => ipcRenderer.invoke("future:rag-status"),
  getProfileStatus: (): Promise<FutureFeatureStatus> => ipcRenderer.invoke("future:profile-status")
};

contextBridge.exposeInMainWorld("localDocs", localDocsApi);

export type LocalDocsApi = typeof localDocsApi;

