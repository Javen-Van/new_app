export type RagQuery = {
  question: string;
  scope: "workspace" | "current-file";
};

export type RagAnswer = {
  answer: string;
  citations: Array<{
    filePath: string;
    startLine: number;
    endLine: number;
    excerpt: string;
  }>;
};

export async function askWorkspace(_query: RagQuery): Promise<RagAnswer> {
  throw new Error("TODO: Implement RAG over the local Markdown index. See DESIGN.md.");
}

