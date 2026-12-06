export type SourceType = "article" | "social";

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface UsageStatus {
  limitAnalyses: number;
  remainingAnalyses: number;
  usedAnalyses: number;
  source: "tavily" | "local";
  exhausted: boolean;
}

export interface ExtractedArticleMeta {
  url: string;
  extracted: boolean;
  fullTextExtracted: boolean;
  title?: string;
  authorName?: string;
  urlKeywords?: string;
}

export interface AnalysisInput {
  sourceType: SourceType;
  mainPoint: string;
  sourceUrl: string;
  authorName: string;
  profileName: string;
  socialPostText: string;
  copiedArticleText?: string;
  relatedUrls: string[];
}

export interface ParsedAnalysisSections {
  widerContext: string;
  authorAndInterests: string;
  sourcesUsed: string;
  pauseBeforeSharing: string;
}

export interface AnalysisResponse {
  rawMarkdown: string;
  sections: ParsedAnalysisSections;
  groundingSources: GroundingSource[];
  searchQueries: string[];
  analyzedAt: string;
  usage?: UsageStatus;
  extractedMeta?: ExtractedArticleMeta;
}

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  groundingSources?: GroundingSource[];
  createdAt: string;
}
