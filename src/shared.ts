export type MarkdownFile = {
  name: string;
  relativePath: string;
  size: number;
  updatedAt: string;
};

export type WorkspaceSnapshot = {
  rootName: string;
  rootPath: string;
  files: MarkdownFile[];
};

export type FileReadResult = {
  relativePath: string;
  content: string;
  size: number;
  updatedAt: string;
};

export type SaveResult = {
  relativePath: string;
  size: number;
  updatedAt: string;
};

export type FutureFeatureStatus = {
  enabled: false;
  label: string;
  reason: string;
};

