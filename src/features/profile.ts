export type ProfileInsight = {
  type: "industry" | "product" | "expertise" | "workflow" | "term";
  value: string;
  confidence: number;
  evidenceCount: number;
  evidence: ProfileEvidence[];
  status: "inferred" | "confirmed" | "rejected" | "stale";
};

export type ProfileEvidence = {
  filePath: string;
  startLine: number;
  endLine: number;
  excerpt: string;
  reason: string;
};

export type UserSignal = {
  source: "document" | "interaction" | "explicit-feedback";
  label: string;
  confidence: number;
  evidence?: ProfileEvidence;
};

export async function collectUserSignals(): Promise<UserSignal[]> {
  throw new Error("TODO: Collect internal user signals from the local document index. See DESIGN.md.");
}

export async function analyzeUserProfile(_signals: UserSignal[]): Promise<ProfileInsight[]> {
  throw new Error("TODO: Analyze internal user profile insights with evidence. See DESIGN.md.");
}
