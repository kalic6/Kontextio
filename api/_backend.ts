import "dotenv/config";
import fs from "fs";
import type { IncomingMessage, ServerResponse } from "http";
import os from "os";
import path from "path";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const MODEL_NAME = "gemini-4-hydrogen";
const FALLBACK_MODEL_NAME = "gemini-3.1-flash-lite";
const MONTHLY_ANALYSIS_LIMIT = 500;
const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), "kontextio-data")
  : path.resolve(process.cwd(), ".data");
const USAGE_FILE = path.join(DATA_DIR, "monthly_usage.json");

type SourceType = "article" | "social";

interface GroundingSource {
  title: string;
  uri: string;
}

interface TavilyResultItem {
  title: string;
  url: string;
  content: string;
}

interface TavilyExtractResult {
  url: string;
  extracted: boolean;
  title?: string;
  rawContent?: string;
}

interface HtmlMetadataResult {
  reachable: boolean;
  blocked: boolean;
  title: string | null;
  authorName: string | null;
}

interface ParsedArticleDetails {
  usable: boolean;
  title: string | null;
  authorName: string | null;
  topicQuery: string;
}

interface UsageStatus {
  limitAnalyses: number;
  remainingAnalyses: number;
  usedAnalyses: number;
  source: "tavily" | "local";
  exhausted: boolean;
}

interface ParsedAnalysisSections {
  widerContext: string;
  authorAndInterests: string;
  sourcesUsed: string;
  pauseBeforeSharing: string;
}

interface NormalizedAnalyzePayload {
  sourceType: SourceType;
  mainPoint: string;
  sourceUrl: string;
  authorName: string;
  profileName: string;
  socialPostText: string;
  copiedArticleText: string;
  relatedUrls: string[];
}

export type HttpReq = IncomingMessage & { body?: unknown };
export type HttpRes = ServerResponse;

export function sendJson(res: HttpRes, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: HttpReq): Promise<unknown> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") {
      try {
        return JSON.parse(req.body);
      } catch {
        throw new Error("INVALID_JSON_BODY");
      }
    }
    return req.body;
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const MAX_BYTES = 1024 * 1024;

    req.on("data", (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.byteLength;
      if (totalBytes > MAX_BYTES) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf-8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("INVALID_JSON_BODY"));
      }
    });

    req.on("error", (err) => {
      reject(err);
    });
  });
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error("GEMINI_API_KEY_MISSING");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function getTavilyApiKey(): string {
  const key = process.env.TAVILY_API_KEY;
  if (!key || key === "MY_TAVILY_API_KEY") {
    throw new Error("TAVILY_API_KEY_MISSING");
  }
  return key;
}

function getCurrentMonthKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function readLocalMonthlyCount(): number {
  try {
    if (!fs.existsSync(USAGE_FILE)) return 0;
    const raw = fs.readFileSync(USAGE_FILE, "utf-8");
    const parsed = JSON.parse(raw) as { month?: string; count?: number };
    if (parsed.month === getCurrentMonthKey() && typeof parsed.count === "number") {
      return Math.max(0, parsed.count);
    }
    return 0;
  } catch {
    return 0;
  }
}

function incrementLocalMonthlyCount(): number {
  const currentMonth = getCurrentMonthKey();
  const nextCount = readLocalMonthlyCount() + 1;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(
      USAGE_FILE,
      JSON.stringify({ month: currentMonth, count: nextCount }, null, 2),
      "utf-8"
    );
  } catch (err) {
    console.warn("Could not persist local monthly usage fallback:", err);
  }
  return nextCount;
}

async function getMonthlyUsageStatus(): Promise<UsageStatus> {
  const localUsed = readLocalMonthlyCount();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);

  try {
    const tavilyKey = getTavilyApiKey();
    const res = await fetch("https://api.tavily.com/usage", {
      method: "GET",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${tavilyKey}`,
      },
    });

    if (res.ok) {
      const data = (await res.json()) as {
        key?: { usage?: number; limit?: number | null };
        account?: { plan_usage?: number; plan_limit?: number | null };
      };

      const keyLimit = data?.key?.limit;
      const keyUsage = data?.key?.usage ?? 0;
      const planLimit = data?.account?.plan_limit;
      const planUsage = data?.account?.plan_usage ?? 0;

      let tavilyUsedAnalyses: number | null = null;

      if (typeof keyLimit === "number" && keyLimit > 0) {
        const remainingCredits = Math.max(0, keyLimit - keyUsage);
        const tavilyRemaining = Math.min(
          MONTHLY_ANALYSIS_LIMIT,
          Math.floor(remainingCredits / 2)
        );
        tavilyUsedAnalyses = Math.max(0, MONTHLY_ANALYSIS_LIMIT - tavilyRemaining);
      } else if (typeof planLimit === "number" && planLimit > 0) {
        const remainingCredits = Math.max(0, planLimit - planUsage);
        const tavilyRemaining = Math.min(
          MONTHLY_ANALYSIS_LIMIT,
          Math.floor(remainingCredits / 2)
        );
        tavilyUsedAnalyses = Math.max(0, MONTHLY_ANALYSIS_LIMIT - tavilyRemaining);
      }

      if (tavilyUsedAnalyses !== null) {
        const usedAnalyses = Math.min(
          MONTHLY_ANALYSIS_LIMIT,
          Math.max(tavilyUsedAnalyses, localUsed)
        );
        const remainingAnalyses = Math.max(0, MONTHLY_ANALYSIS_LIMIT - usedAnalyses);
        return {
          limitAnalyses: MONTHLY_ANALYSIS_LIMIT,
          remainingAnalyses,
          usedAnalyses,
          source: tavilyUsedAnalyses > localUsed ? "tavily" : "local",
          exhausted: remainingAnalyses <= 0,
        };
      }
    }
  } catch (err) {
    console.warn("Tavily /usage lookup failed, falling back to local counter:", err);
  } finally {
    clearTimeout(timeout);
  }

  const remainingAnalyses = Math.max(0, MONTHLY_ANALYSIS_LIMIT - localUsed);
  return {
    limitAnalyses: MONTHLY_ANALYSIS_LIMIT,
    remainingAnalyses,
    usedAnalyses: Math.min(MONTHLY_ANALYSIS_LIMIT, localUsed),
    source: "local",
    exhausted: remainingAnalyses <= 0,
  };
}

function isSafePublicUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\s+/g, " ")
    .trim();
}

function isCookieOrBlockTitle(title: string | null | undefined): boolean {
  if (!title) return true;
  const lower = title.toLowerCase();
  return (
    lower.includes("just a moment") ||
    lower.includes("attention required") ||
    lower.includes("access denied") ||
    lower.includes("souhlas") ||
    lower.includes("cookies") ||
    lower.includes("ochrana soukromí") ||
    lower.includes("nastavení soukromí") ||
    lower.includes("robot") ||
    lower.includes("captcha") ||
    lower.includes("403 forbidden") ||
    lower.includes("404 not found")
  );
}

function isBlockedOrCookieText(rawText: string): boolean {
  if (!rawText || rawText.trim().length < 120) return true;
  const sample = rawText.slice(0, 2500).toLowerCase();

  const blockPatterns = [
    "just a moment",
    "ray id",
    "dokončete bezpečnostní kontrolu",
    "enable javascript and cookies to continue",
    "attention required! | cloudflare",
    "access denied",
    "please verify you are a human",
    "povolte soubory cookie",
    "souhlas s používáním cookies",
    "nastavení ochrany soukromí",
    "seznam.cz, a.s., a jeho partneři",
    "abychom vám mohli nabídnout obsah na míru",
    "váš souhlas se zpracováním osobních údajů",
  ];

  const matchedBlocks = blockPatterns.filter((p) => sample.includes(p)).length;
  if (matchedBlocks >= 1 && rawText.trim().length < 2500) {
    return true;
  }
  if (matchedBlocks >= 2) {
    return true;
  }
  return false;
}

function extractMetaTagContent(html: string, attrName: string, attrValue: string): string | null {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta\\b[^>]*\\b${attrName}\\s*=\\s*["']${escaped}["'][^>]*\\bcontent\\s*=\\s*["']([^"']+)["'][^>]*>`,
      "i"
    ),
    new RegExp(
      `<meta\\b[^>]*\\bcontent\\s*=\\s*["']([^"']+)["'][^>]*\\b${attrName}\\s*=\\s*["']${escaped}["'][^>]*>`,
      "i"
    ),
  ];

  for (const regex of patterns) {
    const match = regex.exec(html);
    if (match?.[1]) {
      const cleaned = decodeHtmlEntities(match[1]);
      if (cleaned) return cleaned;
    }
  }
  return null;
}

function isLikelyPersonAuthor(name: string, domain: string): boolean {
  const cleaned = name.trim();
  if (!cleaned || cleaned.length < 3 || cleaned.length > 100) return false;
  if (/^https?:\/\//i.test(cleaned)) return false;
  const lower = cleaned.toLowerCase();
  const baseDomain = domain.toLowerCase().replace(/^www\./, "").split(".")[0] ?? "";
  if (
    lower === domain.toLowerCase() ||
    (baseDomain.length >= 3 && lower === baseDomain) ||
    lower === "redakce" ||
    lower === "admin" ||
    lower === "editor"
  ) {
    return false;
  }
  return true;
}

function collectJsonLdAuthors(
  node: unknown,
  domain: string,
  personNames: string[],
  otherNames: string[]
): void {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectJsonLdAuthors(item, domain, personNames, otherNames);
    }
    return;
  }
  if (typeof node !== "object") return;

  const obj = node as Record<string, unknown>;

  if (obj.author !== undefined) {
    const extractFromAuthorValue = (val: unknown) => {
      if (!val) return;
      if (Array.isArray(val)) {
        for (const item of val) extractFromAuthorValue(item);
        return;
      }
      if (typeof val === "string") {
        const cleaned = decodeHtmlEntities(val);
        if (isLikelyPersonAuthor(cleaned, domain)) {
          personNames.push(cleaned);
        }
        return;
      }
      if (typeof val === "object") {
        const aObj = val as Record<string, unknown>;
        const aType = String(aObj["@type"] ?? "").toLowerCase();
        const rawName = typeof aObj.name === "string" ? decodeHtmlEntities(aObj.name) : "";
        if (!rawName) return;
        if (aType.includes("organization")) {
          if (isLikelyPersonAuthor(rawName, domain)) {
            otherNames.push(rawName);
          }
        } else if (isLikelyPersonAuthor(rawName, domain)) {
          personNames.push(rawName);
        }
      }
    };
    extractFromAuthorValue(obj.author);
  }

  for (const [key, val] of Object.entries(obj)) {
    if (key !== "author" && (typeof val === "object" || Array.isArray(val))) {
      collectJsonLdAuthors(val, domain, personNames, otherNames);
    }
  }
}

function extractTitleFromJsonLd(node: unknown): string | null {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = extractTitleFromJsonLd(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof node !== "object") return null;
  const obj = node as Record<string, unknown>;
  const nodeType = String(obj["@type"] ?? "").toLowerCase();
  if (
    (nodeType.includes("article") || nodeType.includes("news") || nodeType.includes("posting")) &&
    typeof obj.headline === "string"
  ) {
    return decodeHtmlEntities(obj.headline);
  }
  for (const val of Object.values(obj)) {
    if (typeof val === "object" || Array.isArray(val)) {
      const found = extractTitleFromJsonLd(val);
      if (found) return found;
    }
  }
  return null;
}

async function fetchHtmlAuthorMetadata(targetUrl: string): Promise<HtmlMetadataResult> {
  if (!isSafePublicUrl(targetUrl)) {
    return { reachable: false, blocked: true, title: null, authorName: null };
  }

  const domain = extractDomain(targetUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);

  try {
    const res = await fetch(targetUrl, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "cs-CZ,cs;q=0.9,en;q=0.8",
      },
    });

    if (!res.ok) {
      return {
        reachable: false,
        blocked: true,
        title: null,
        authorName: null,
      };
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
      return { reachable: false, blocked: false, title: null, authorName: null };
    }

    const reader = res.body?.getReader();
    let html = "";
    if (reader) {
      const decoder = new TextDecoder("utf-8", { fatal: false });
      let bytesRead = 0;
      const MAX_BYTES = 600_000;
      while (bytesRead < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        bytesRead += value.byteLength;
        html += decoder.decode(value, { stream: true });
      }
      html += decoder.decode();
      try {
        await reader.cancel();
      } catch {
        // ignore cancel errors
      }
    } else {
      html = (await res.text()).slice(0, 600_000);
    }

    const lower = html.slice(0, 5000).toLowerCase();
    if (
      (lower.includes("just a moment") && lower.includes("cloudflare")) ||
      lower.includes("dokončete bezpečnostní kontrolu") ||
      lower.includes("enable javascript and cookies to continue") ||
      (res.url.includes("cmp.") && !html.includes("NewsArticle"))
    ) {
      return { reachable: false, blocked: true, title: null, authorName: null };
    }

    const personNames: string[] = [];
    const otherNames: string[] = [];
    let jsonLdTitle: string | null = null;

    const ldJsonRegex =
      /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let ldMatch: RegExpExecArray | null;
    while ((ldMatch = ldJsonRegex.exec(html)) !== null) {
      const rawJson = ldMatch[1]?.trim();
      if (!rawJson) continue;
      try {
        const parsed = JSON.parse(rawJson) as unknown;
        collectJsonLdAuthors(parsed, domain, personNames, otherNames);
        if (!jsonLdTitle) {
          jsonLdTitle = extractTitleFromJsonLd(parsed);
        }
      } catch {
        // Ignore malformed JSON-LD blocks
      }
    }

    const headEnd = html.indexOf("</head>");
    const headHtml = headEnd !== -1 ? html.slice(0, headEnd + 7) : html.slice(0, 120_000);

    const metaAuthor =
      extractMetaTagContent(headHtml, "name", "author") ||
      extractMetaTagContent(headHtml, "property", "article:author") ||
      extractMetaTagContent(headHtml, "name", "cXenseParse:author") ||
      extractMetaTagContent(headHtml, "name", "parsely-author") ||
      extractMetaTagContent(headHtml, "name", "byl");

    const uniquePersons = Array.from(new Set(personNames));
    let authorName: string | null = null;
    if (uniquePersons.length > 0) {
      authorName = uniquePersons.slice(0, 3).join(", ");
    } else if (metaAuthor && isLikelyPersonAuthor(metaAuthor, domain)) {
      authorName = metaAuthor;
    } else if (otherNames.length > 0) {
      authorName = Array.from(new Set(otherNames)).slice(0, 2).join(", ");
    }

    const ogTitle =
      extractMetaTagContent(headHtml, "property", "og:title") ||
      extractMetaTagContent(headHtml, "name", "title");
    const rawTitleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(headHtml)?.[1];
    const candidateTitle =
      jsonLdTitle || ogTitle || (rawTitleTag ? decodeHtmlEntities(rawTitleTag) : null);
    const title = isCookieOrBlockTitle(candidateTitle) ? null : candidateTitle;

    return {
      reachable: true,
      blocked: false,
      title,
      authorName,
    };
  } catch (err) {
    console.warn("HTML metadata fetch failed smoothly:", err);
    return { reachable: false, blocked: true, title: null, authorName: null };
  } finally {
    clearTimeout(timeout);
  }
}

async function runTavilyExtract(targetUrl: string): Promise<TavilyExtractResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const tavilyKey = getTavilyApiKey();
    const res = await fetch("https://api.tavily.com/extract", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tavilyKey}`,
      },
      body: JSON.stringify({
        urls: [targetUrl],
        extract_depth: "advanced",
      }),
    });

    if (!res.ok) {
      console.warn(`Tavily extract returned HTTP ${res.status} for ${targetUrl}`);
      return { url: targetUrl, extracted: false };
    }

    const data = (await res.json()) as {
      results?: Array<{
        url?: string;
        title?: string;
        raw_content?: string;
      }>;
    };

    const first = data?.results?.[0];
    const rawContent = typeof first?.raw_content === "string" ? first.raw_content.trim() : "";

    if (!rawContent || isBlockedOrCookieText(rawContent)) {
      return { url: targetUrl, extracted: false };
    }

    const rawTitle = typeof first?.title === "string" ? first.title.trim() : undefined;
    return {
      url: (first?.url ?? targetUrl).trim(),
      extracted: true,
      title: isCookieOrBlockTitle(rawTitle) ? undefined : rawTitle,
      rawContent,
    };
  } catch (err) {
    console.warn("Tavily extract failed smoothly:", err);
    return { url: targetUrl, extracted: false };
  } finally {
    clearTimeout(timeout);
  }
}

async function runTavilySearch(query: string): Promise<TavilyResultItem[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7500);
  try {
    const tavilyKey = getTavilyApiKey();
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tavilyKey}`,
      },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        max_results: 5,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`TAVILY_ERROR_${res.status}: ${errText}`);
    }

    const data = (await res.json()) as {
      results?: Array<{
        title?: string;
        url?: string;
        content?: string;
      }>;
    };

    return (data.results ?? [])
      .filter((r): r is { title?: string; url: string; content?: string } =>
        Boolean(r?.url && typeof r.url === "string")
      )
      .map((r) => ({
        title: (r.title ?? r.url).trim(),
        url: r.url.trim(),
        content: (r.content ?? "").trim(),
      }));
  } finally {
    clearTimeout(timeout);
  }
}

function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function extractKeywordsFromUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl);
    let pathStr = decodeURIComponent(parsed.pathname);
    pathStr = pathStr
      .replace(/[-_]\d{5,}[a-z0-9_-]*$/i, "")
      .replace(/\.(html?|php|aspx?)$/i, "");

    const boilerplate = new Set([
      "clanek",
      "clanky",
      "zpravy",
      "zprava",
      "article",
      "articles",
      "news",
      "story",
      "domaci",
      "zahranicni",
      "ekonomika",
      "koktejl",
      "komentare",
      "nazory",
      "kultura",
      "sport",
      "veda",
      "auto",
      "index",
      "amp",
    ]);

    const tokens = pathStr
      .split(/[/\-_+.,]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !boilerplate.has(t.toLowerCase()));

    return tokens.join(" ").slice(0, 220).trim();
  } catch {
    return "";
  }
}

function buildFallbackTopicQuery(
  input: NormalizedAnalyzePayload,
  title?: string | null,
  urlKeywords?: string
): string {
  const domain = extractDomain(input.sourceUrl);
  const parts: string[] = [];

  if (input.mainPoint) {
    parts.push(input.mainPoint.slice(0, 180));
  }
  if (title && !isCookieOrBlockTitle(title)) {
    parts.push(title.slice(0, 140));
  }
  if (!input.mainPoint && !title && urlKeywords) {
    parts.push(urlKeywords);
  } else if (urlKeywords && parts.join(" ").length < 90) {
    parts.push(urlKeywords);
  }
  if (parts.length === 0 && domain) {
    parts.push(domain);
  }

  return parts.join(" ").replace(/\s+/g, " ").trim().slice(0, 350);
}

async function parseExtractedArticleWithGemini(
  ai: GoogleGenAI,
  extractResult: TavilyExtractResult,
  htmlMeta: HtmlMetadataResult,
  input: NormalizedAnalyzePayload,
  urlKeywords: string
): Promise<ParsedArticleDetails> {
  const bestKnownTitle = htmlMeta.title || extractResult.title || null;
  const fallbackTopic = buildFallbackTopicQuery(input, bestKnownTitle, urlKeywords);

  const textSource = input.copiedArticleText
    ? input.copiedArticleText
    : extractResult.extracted && extractResult.rawContent
      ? extractResult.rawContent
      : "";

  if (!textSource || isBlockedOrCookieText(textSource)) {
    return {
      usable: false,
      title: bestKnownTitle,
      authorName: htmlMeta.authorName,
      topicQuery: fallbackTopic,
    };
  }

  const excerptForParsing = textSource.slice(0, 16000);
  const parsePrompt = `Analyzuj text článku (${extractResult.url || input.sourceUrl}).
Z textu zjisti:
1) Zda jde o skutečný obsah článku (usable = true), nebo jen o cookie lištu, souhlas se zpracováním údajů, chybovou/přihlašovací/paywall/anti-bot stránku bez obsahu článku (usable = false).
2) Přesný titulek článku (title), pokud je v textu patrný.
3) Přesné jméno konkrétního autora nebo redaktora článku (authorName), pokud je v textu uvedeno; pokud není, vrať null.
4) Krátký a výstižný vyhledávací dotaz (topicQuery, max 15 slov) pro vyhledání širšího kontextu a ověření faktů k tomuto tématu.${
    input.mainPoint ? `\nUživatel shrnul hlavní pointu takto: "${input.mainPoint}"` : ""
  }${urlKeywords ? `\nKlíčová slova z URL adresy: "${urlKeywords}"` : ""}

Text:
"""
${excerptForParsing}
"""`;

  try {
    const response = await ai.models.generateContent({
      model: FALLBACK_MODEL_NAME,
      contents: parsePrompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            usable: { type: Type.BOOLEAN },
            title: { type: Type.STRING, nullable: true },
            authorName: { type: Type.STRING, nullable: true },
            topicQuery: { type: Type.STRING },
          },
          required: ["usable", "topicQuery"],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "{}").trim()) as {
      usable?: boolean;
      title?: string | null;
      authorName?: string | null;
      topicQuery?: string;
    };

    const usable = Boolean(parsed.usable);
    const candidateTitle = parsed.title?.trim() || bestKnownTitle;
    const title = isCookieOrBlockTitle(candidateTitle) ? null : candidateTitle;
    const tavilyAuthor = parsed.authorName?.trim() || null;
    const combinedAuthor = htmlMeta.authorName || tavilyAuthor || null;
    const topicQuery =
      (usable && parsed.topicQuery?.trim()) ||
      buildFallbackTopicQuery(input, title, urlKeywords);

    return {
      usable,
      title,
      authorName: combinedAuthor,
      topicQuery: topicQuery.slice(0, 350),
    };
  } catch (err) {
    console.warn("Pre-extraction parsing with Gemini failed, using fallback:", err);
    return {
      usable: true,
      title: bestKnownTitle,
      authorName: htmlMeta.authorName,
      topicQuery: fallbackTopic,
    };
  }
}

function buildAuthorQuery(
  input: NormalizedAnalyzePayload,
  confirmedAuthor: string | null,
  extractedUrl?: string
): string | null {
  const domain = extractDomain(input.sourceUrl || extractedUrl || input.relatedUrls[0] || "");
  const effectiveAuthor = input.authorName || confirmedAuthor || "";

  if (effectiveAuthor) {
    const parts = [effectiveAuthor];
    if (
      input.profileName &&
      input.profileName.toLowerCase() !== effectiveAuthor.toLowerCase()
    ) {
      parts.push(input.profileName);
    }
    if (domain) {
      parts.push(domain);
    }
    return `${parts.join(" ")} autor novinář pozadí historie zájmy`.slice(0, 300);
  }

  if (input.profileName) {
    const parts = [input.profileName];
    if (domain) parts.push(domain);
    return `${parts.join(" ")} profil pozadí historie zájmy`.slice(0, 300);
  }

  if (domain) {
    return `${domain} médium vydavatel vlastník zaměření historie kredibilita`;
  }

  return null;
}

function buildAnalyzeSystemInstruction(): string {
  const today = new Date().toLocaleDateString("cs-CZ", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return `Jsi věcný, klidný analytik informací a průvodce kritickým myšlením. Dnešní datum je ${today}.

Tvým úkolem je pomoci uživateli zasadit konkrétní informaci do širšího kontextu na základě staženého nebo vloženého textu článku (pokud je k dispozici), klíčových slov z URL adresy, hlavní pointy uživatele, podkladů z internetového vyhledávání (Tavily) a tvých vlastních znalostí, a podpořit zamyšlení nad jejím sdílením.
Komunikuj výhradně česky, spisovným, klidným, neutrálním a partnerským tónem.
Nikdy nemoralizuj, nekázej, nepoučuj a nezesměšňuj uživatele ani zdroje. Drž se ověřitelných faktů, kontextu a transparentního rozlišení mezi tím, co je v dodaných podkladech doložené, co je interpretace a co nelze ověřit.

DŮLEŽITÉ PRAVIDLO PRO ZDROJE, BLOKOVANÉ WEBY A AUTORA:
- Pracuješ výhradně s podklady dodanými v promptu (hlavní pointa uživatele, klíčová slova z URL, název média/domény, případný extrahovaný nebo uživatelem zkopírovaný text článku a výsledky vyhledávání Tavily Search).
- Pokud se z webu nepodařilo stáhnout plný text článku (web blokuje automatické čtení nebo zobrazuje cookie lištu), NIKDY nepiš, že analýzu nelze provést. Využij hlavní pointu uživatele, téma z klíčových slov v URL adrese, název média a související zprávy z jiných webů nalezené přes Tavily Search a vytvoř plnohodnotný rozbor kontextu.
- Pokud je v podkladech uveden „POTVRZENÝ AUTOR / REDAKTOR ČLÁNKU“, v sekci „2. Autor a jeho možné zájmy“ pracuj přímo s tímto konkrétním jménem redaktora/autora i s kontextem daného média.
- Pokud u článku z URL není znám konkrétní autor (nebyl zadán uživatelem ani načten z HTML metadat či Tavily), uveď v sekci „2. Autor a jeho možné zájmy“, že konkrétní jméno redaktora nebylo možné ze stránky automaticky načíst (a uživatel jej případně může doplnit), a věcně zhodnoť samotné médium (doménu), jeho vydavatele, vlastnické pozadí a zaměření.
- Nikdy si nevymýšlej URL adresy. V sekci „3. Použité zdroje“ uváděj pouze reálné klikatelné odkazy ve formátu Markdown ([Název zdroje](https://...)), které pocházejí z dodaných výsledků vyhledávání nebo je vložil uživatel.

Svou odpověď VŽDY rozděl přesně do následujících 4 sekcí s těmito přesnými nadpisy úrovně ## (dodrž přesné znění nadpisů, aby šla analýza přehledně zobrazit):

## 1. Širší kontext problému
Vysvětli, k čemu se informace nebo tvrzení vztahuje, jaký je dosavadní vývoj nebo širší rámec tématu, co je známý a ověřený fakt podle dodaných podkladů a jaké podstatné souvislosti, data, časový kontext nebo pohledy v původním sdělení chybí či jsou zjednodušené.

## 2. Autor a jeho možné zájmy
Uveď, kdo je potvrzený konkrétní autor/redaktor, profil nebo médium stojící za informací a jaké může mít profesní, finanční, politické, institucionální, aktivistické nebo reputační zájmy v daném tématu či proč téma tímto způsobem rámuje. Pokud konkrétní jméno redaktora u URL nešlo načíst, zhodnoť alespoň samotné médium (doménu) a upozorni, že jméno redaktora je možné do formuláře doplnit ručně.

## 3. Použité zdroje
Uveď konkrétní klikatelné odkazy ve formátu Markdown ([Název zdroje / instituce](https://...)) vycházející z dodaných podkladů a vstupních URL uživatele. Ke každému odkazu stručně jednou větou napiš, co konkrétně dokládá nebo proč je pro kontext užitečný.

## 4. Zastavení před sdílením
Krátce a bez hodnocení shrň hlavní momenty, které stojí za pozornost před případným šířením informace. Poté uživateli polož přesně tyto dvě otázky (každou na samostatný řádek jako odrážku nebo výraznou otázku):
- Chceš tuto informaci i po přečtení souvislostí sdílet dál?
- Proč si myslíš, že je užitečné, aby se tato informace dostala k dalším lidem?`;
}

const CHAT_SYSTEM_INSTRUCTION = `Jsi věcný, klidný analytik informací a průvodce kritickým myšlením. Pokračuješ v rozhovoru s uživatelem nad informací, kterou jste před chvílí společně zasadili do kontextu.

Tvůj styl komunikace:
- Klidný, věcný, respektující a bez moralizování či kázání.
- Pomáháš uživateli promyslet jeho vlastní důvody pro sdílení nebo nesdílení informace.
- Pokud uživatel zvažuje informaci sdílet, pomoz mu zvážit dopad na příjemce a případně navrhni, jaký konkrétní kontext, upozornění nebo zdroj by bylo užitečné k příspěvku doplnit, aby sdílení bylo zodpovědné a srozumitelné.
- Pokud uživatel nechce informaci sdílet nebo má pochybnosti, pomoz mu je věcně pojmenovat.
- Nemáš přístup k živému internetu v tomto navazujícím chatu – pracuj se zdroji a fakty z předchozí analýzy a nikdy si nevymýšlej nové URL adresy.
- Odpovídej stručně, přehledně a v češtině.`;

function parseAnalysisSections(markdown: string): ParsedAnalysisSections {
  const text = markdown.replace(/\r\n/g, "\n").trim();

  const headingPatterns: Array<{
    key: keyof ParsedAnalysisSections;
    regex: RegExp;
  }> = [
    {
      key: "widerContext",
      regex: /^#{1,3}\s*(?:1[.)]?\s*)?Širší kontext problému.*$/im,
    },
    {
      key: "authorAndInterests",
      regex: /^#{1,3}\s*(?:2[.)]?\s*)?Autor a jeho možné zájmy.*$/im,
    },
    {
      key: "sourcesUsed",
      regex: /^#{1,3}\s*(?:3[.)]?\s*)?Použité zdroje.*$/im,
    },
    {
      key: "pauseBeforeSharing",
      regex: /^#{1,3}\s*(?:4[.)]?\s*)?Zastavení před sdílením.*$/im,
    },
  ];

  const matches: Array<{
    key: keyof ParsedAnalysisSections;
    index: number;
    endOfHeading: number;
  }> = [];

  for (const item of headingPatterns) {
    const match = item.regex.exec(text);
    if (match && typeof match.index === "number") {
      matches.push({
        key: item.key,
        index: match.index,
        endOfHeading: match.index + match[0].length,
      });
    }
  }

  matches.sort((a, b) => a.index - b.index);

  const sections: ParsedAnalysisSections = {
    widerContext: "",
    authorAndInterests: "",
    sourcesUsed: "",
    pauseBeforeSharing: "",
  };

  if (matches.length === 0) {
    sections.widerContext = text;
    return sections;
  }

  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const next = matches[i + 1];
    const sliceEnd = next ? next.index : text.length;
    sections[current.key] = text.slice(current.endOfHeading, sliceEnd).trim();
  }

  return sections;
}

function isValidHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function parseAndValidateInput(rawBody: unknown): {
  data?: NormalizedAnalyzePayload;
  error?: string;
} {
  const body = rawBody as Record<string, unknown> | null | undefined;
  const sourceType: SourceType = body?.sourceType === "social" ? "social" : "article";
  const mainPoint = typeof body?.mainPoint === "string" ? body.mainPoint.trim() : "";
  const sourceUrl = typeof body?.sourceUrl === "string" ? body.sourceUrl.trim() : "";
  const authorName = typeof body?.authorName === "string" ? body.authorName.trim() : "";
  const profileName = typeof body?.profileName === "string" ? body.profileName.trim() : "";
  const socialPostText =
    typeof body?.socialPostText === "string" ? body.socialPostText.trim() : "";
  const copiedArticleText =
    typeof body?.copiedArticleText === "string" ? body.copiedArticleText.trim() : "";

  const relatedUrlsRaw = Array.isArray(body?.relatedUrls) ? body.relatedUrls : [];
  const relatedUrls: string[] = [];
  for (const item of relatedUrlsRaw) {
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (trimmed) {
        if (!isValidHttpUrl(trimmed)) {
          return {
            error: `Související odkaz „${trimmed}“ nemá platný formát URL (http:// nebo https://).`,
          };
        }
        if (trimmed.length > 2000) {
          return { error: "Jeden ze souvisejících odkazů je příliš dlouhý." };
        }
        relatedUrls.push(trimmed);
      }
    }
  }

  if (sourceType === "article") {
    if (!sourceUrl) {
      return {
        error: "U informace z článku je vyplnění odkazu (URL) povinné.",
      };
    }
    if (!isValidHttpUrl(sourceUrl)) {
      return {
        error: "Zadaný odkaz na článek musí být platná adresa začínající http:// nebo https://.",
      };
    }
  } else {
    if (!mainPoint) {
      return {
        error:
          "U příspěvku ze sociální sítě je povinné pole „Co je podle tebe hlavní sdělení této informace?“.",
      };
    }
    if (!authorName) {
      return {
        error: "U příspěvku ze sociální sítě je povinné vyplnit jméno autora.",
      };
    }
  }

  if (
    mainPoint.length > 4000 ||
    sourceUrl.length > 2000 ||
    authorName.length > 300 ||
    profileName.length > 300 ||
    socialPostText.length > 10000 ||
    copiedArticleText.length > 15000
  ) {
    return { error: "Zadaný text přesahuje povolenou délku." };
  }

  return {
    data: {
      sourceType,
      mainPoint,
      sourceUrl,
      authorName,
      profileName,
      socialPostText,
      copiedArticleText,
      relatedUrls: relatedUrls.slice(0, 10),
    },
  };
}

function formatTavilyResultsSection(title: string, results: TavilyResultItem[]): string {
  if (results.length === 0) {
    return `${title}:\n(Vyhledávání nevrátilo žádné výsledky.)`;
  }
  const formatted = results
    .map(
      (r, idx) =>
        `[${idx + 1}] Titulek: ${r.title}\nURL: ${r.url}\nÚryvek: ${r.content || "(bez úryvku)"}`
    )
    .join("\n\n");
  return `${title}:\n${formatted}`;
}

function formatUserAnalysisPrompt(
  input: NormalizedAnalyzePayload,
  extractedArticle?: {
    url: string;
    usable: boolean;
    title: string | null;
    urlKeywords: string;
    confirmedAuthor: string | null;
    authorSource: "user" | "html_meta" | "tavily_extract" | "none";
    rawContent?: string;
    isUserCopiedText?: boolean;
  },
  topicResults?: TavilyResultItem[],
  authorResults?: TavilyResultItem[] | null
): string {
  const sections: string[] = [];
  const domain = extractDomain(input.sourceUrl || input.relatedUrls[0] || "");
  const urlKeywords =
    extractedArticle?.urlKeywords ||
    extractKeywordsFromUrl(input.sourceUrl || input.relatedUrls[0] || "");

  if (input.sourceType === "article") {
    sections.push(
      `Vstup uživatele:\nTyp zdroje: Článek s vlastní URL\nOdkaz na článek (URL): ${input.sourceUrl}\nDoména / médium: ${domain}${
        urlKeywords ? `\nKlíčová slova vytěžená z URL adresy: ${urlKeywords}` : ""
      }${input.authorName ? `\nJméno autora zadané uživatelem: ${input.authorName}` : ""}`
    );
    if (input.mainPoint) {
      sections.push(`Hlavní sdělení článku podle uživatele:\n"${input.mainPoint}"`);
    } else {
      sections.push(
        `Hlavní sdělení podle uživatele: (nevyplněno – vycházej ze staženého/zkopírovaného obsahu článku, klíčových slov v URL a výsledků vyhledávání)`
      );
    }
  } else {
    sections.push(
      `Vstup uživatele:\nTyp zdroje: Příspěvek ze sociální sítě\nHlavní sdělení podle uživatele:\n"${input.mainPoint}"\nJméno autora: ${input.authorName}\nNázev profilu / stránky: ${
        input.profileName || "(neuveden)"
      }`
    );
    if (input.socialPostText) {
      sections.push(`Text příspěvku ze sociální sítě:\n"""\n${input.socialPostText}\n"""`);
    }
    if (input.relatedUrls.length > 0) {
      sections.push(
        `Další související odkazy zadané uživatelem:\n${input.relatedUrls
          .map((u) => `- ${u}`)
          .join("\n")}`
      );
    }
  }

  if (extractedArticle) {
    const authorStatusLine = extractedArticle.confirmedAuthor
      ? `POTVRZENÝ AUTOR / REDAKTOR ČLÁNKU: ${extractedArticle.confirmedAuthor} (zdroj zjištění: ${
          extractedArticle.authorSource === "user"
            ? "zadáno uživatelem"
            : extractedArticle.authorSource === "html_meta"
              ? "HTML metadata / JSON-LD stránky"
              : "text článku z Tavily Extract"
        })`
      : `POTVRZENÝ AUTOR / REDAKTOR ČLÁNKU: (nebyl zjištěn ani z metadat, ani z extrakce textu – zhodnoť prosím samotné médium/doménu ${domain})`;

    if (extractedArticle.usable && extractedArticle.rawContent) {
      sections.push(
        `KROK 0 — ${
          extractedArticle.isUserCopiedText
            ? "TEXT ČLÁNKU VLOŽENÝ UŽIVATELEM"
            : "NAČTENÍ ČLÁNKU A METADAT"
        } (${extractedArticle.url}):\nTitulek článku: ${
          extractedArticle.title || "(nezjištěn)"
        }\n${authorStatusLine}\n\nObsah článku:\n"""\n${extractedArticle.rawContent.slice(
          0,
          15000
        )}\n"""`
      );
    } else {
      sections.push(
        `KROK 0 — NAČTENÍ ČLÁNKU (${extractedArticle.url}):\nTitulek stránky: ${
          extractedArticle.title || "(nezjištěn)"
        }\n${authorStatusLine}\n\nPlný text článku se nepodařilo automaticky načíst (web blokuje automatické čtení nebo zobrazuje cookie lištu). Plynule analyzuj téma na základě hlavní pointy uživatele, klíčových slov z URL (${urlKeywords}), média (${domain}) a zpráv nalezených na jiných webech v Kroku 1.`
      );
    }
  }

  if (topicResults) {
    sections.push(
      formatTavilyResultsSection(
        "KROK 1 — PODKLADY Z VYHLEDÁVÁNÍ (ŠIRŠÍ KONTEXT A DALŠÍ WEBY K TÉMATU)",
        topicResults
      )
    );
  }

  if (authorResults !== undefined) {
    if (authorResults === null) {
      sections.push(
        "KROK 2 — PODKLADY Z VYHLEDÁVÁNÍ (AUTOR A MÉDIUM):\n(Druhý dotaz nebyl proveden, protože nebylo zadáno jméno autora ani URL odkaz.)"
      );
    } else {
      sections.push(
        formatTavilyResultsSection(
          "KROK 2 — PODKLADY Z VYHLEDÁVÁNÍ (KONKRÉTNÍ AUTOR A MÉDIUM)",
          authorResults
        )
      );
    }
  }

  return sections.join("\n\n---\n\n");
}

function mapApiErrorMessage(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);

  if (msg === "INVALID_JSON_BODY") {
    return {
      status: 400,
      message: "Neplatný formát požadavku (JSON).",
    };
  }
  if (msg === "BODY_TOO_LARGE") {
    return {
      status: 413,
      message: "Odeslaný text je příliš velký.",
    };
  }
  if (msg === "GEMINI_API_KEY_MISSING") {
    return {
      status: 500,
      message:
        "Chybí klíč GEMINI_API_KEY v nastavení prostředí na serveru (včetně Vercel Environment Variables).",
    };
  }
  if (msg === "TAVILY_API_KEY_MISSING") {
    return {
      status: 500,
      message:
        "Chybí klíč TAVILY_API_KEY v nastavení prostředí na serveru (včetně Vercel Environment Variables).",
    };
  }
  if (msg.includes("TAVILY_ERROR_429")) {
    return {
      status: 429,
      message:
        "Bezplatný měsíční limit vyhledávání přes Tavily API byl vyčerpán. Zkuste to prosím v dalším měsíci.",
    };
  }
  if (msg.includes("TAVILY_ERROR_")) {
    return {
      status: 502,
      message:
        "Nepodařilo se načíst podklady z vyhledávače Tavily. Zkuste prosím analýzu spustit znovu.",
    };
  }
  if (msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED")) {
    return {
      status: 403,
      message:
        "API klíč Gemini není platný nebo nemá oprávnění. Zkontrolujte jeho nastavení na serveru.",
    };
  }
  if (msg.includes("RESOURCE_EXHAUSTED") || msg.includes("429")) {
    return {
      status: 429,
      message:
        "Dočasně byl překročen limit požadavků na Gemini API. Zkuste to prosím za chvilku znovu.",
    };
  }
  if (msg.includes("UNAVAILABLE") || msg.includes("503")) {
    return {
      status: 503,
      message:
        "Model Gemini je momentálně přetížený. Zkuste prosím analýzu odeslat znovu za několik vteřin.",
    };
  }
  if (msg.includes("NOT_FOUND") || msg.includes("404")) {
    return {
      status: 502,
      message:
        "Požadovaný model Gemini nebyl nalezen. Kontaktujte prosím správce aplikace.",
    };
  }

  return {
    status: 500,
    message:
      "Nepodařilo se dokončit analýzu. Zkuste prosím požadavek odeslat znovu.",
  };
}

async function generatePureGemini(
  ai: GoogleGenAI,
  contents: unknown,
  systemInstruction: string
) {
  try {
    return await ai.models.generateContent({
      model: MODEL_NAME,
      contents: contents as Parameters<typeof ai.models.generateContent>[0]["contents"],
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes("503") ||
      msg.includes("UNAVAILABLE") ||
      msg.includes("429") ||
      msg.includes("RESOURCE_EXHAUSTED")
    ) {
      return await ai.models.generateContent({
        model: FALLBACK_MODEL_NAME,
        contents: contents as Parameters<typeof ai.models.generateContent>[0]["contents"],
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
    }
    throw err;
  }
}

export async function handleHealth(_req: HttpReq, res: HttpRes): Promise<void> {
  sendJson(res, 200, { ok: true });
}

export async function handleUsage(_req: HttpReq, res: HttpRes): Promise<void> {
  const usage = await getMonthlyUsageStatus();
  sendJson(res, 200, usage);
}

export async function handleAnalyze(req: HttpReq, res: HttpRes): Promise<void> {
  try {
    const rawBody = await readJsonBody(req);
    const validated = parseAndValidateInput(rawBody);
    if (validated.error || !validated.data) {
      sendJson(res, 400, { error: validated.error || "Neplatná vstupní data." });
      return;
    }

    const currentUsage = await getMonthlyUsageStatus();
    if (currentUsage.exhausted) {
      sendJson(res, 429, {
        error:
          "Bezplatný měsíční limit 500 analýz v testovacím free režimu byl pro tento měsíc vyčerpán.",
        usage: currentUsage,
      });
      return;
    }

    const ai = getAiClient();
    const input = validated.data;
    const targetUrlToExtract = input.sourceUrl || input.relatedUrls[0] || "";
    const urlKeywords = extractKeywordsFromUrl(targetUrlToExtract);

    let extractedMetaForPrompt:
      | {
          url: string;
          usable: boolean;
          title: string | null;
          urlKeywords: string;
          confirmedAuthor: string | null;
          authorSource: "user" | "html_meta" | "tavily_extract" | "none";
          rawContent?: string;
          isUserCopiedText?: boolean;
        }
      | undefined;

    let parsedArticle: ParsedArticleDetails = {
      usable: false,
      title: null,
      authorName: null,
      topicQuery: buildFallbackTopicQuery(input, null, urlKeywords),
    };

    let confirmedAuthor: string | null = input.authorName || null;

    if (targetUrlToExtract) {
      let extractRes: TavilyExtractResult = {
        url: targetUrlToExtract,
        extracted: false,
      };
      let htmlMeta: HtmlMetadataResult = {
        reachable: false,
        blocked: false,
        title: null,
        authorName: null,
      };

      if (input.copiedArticleText) {
        htmlMeta = await fetchHtmlAuthorMetadata(targetUrlToExtract);
        extractRes = {
          url: targetUrlToExtract,
          extracted: true,
          title: htmlMeta.title ?? undefined,
          rawContent: input.copiedArticleText,
        };
      } else {
        [extractRes, htmlMeta] = await Promise.all([
          runTavilyExtract(targetUrlToExtract),
          fetchHtmlAuthorMetadata(targetUrlToExtract),
        ]);
      }

      parsedArticle = await parseExtractedArticleWithGemini(
        ai,
        extractRes,
        htmlMeta,
        input,
        urlKeywords
      );

      let authorSource: "user" | "html_meta" | "tavily_extract" | "none" = "none";
      if (input.authorName) {
        confirmedAuthor = input.authorName;
        authorSource = "user";
      } else if (htmlMeta.authorName) {
        confirmedAuthor = htmlMeta.authorName;
        authorSource = "html_meta";
      } else if (parsedArticle.authorName) {
        confirmedAuthor = parsedArticle.authorName;
        authorSource = "tavily_extract";
      } else {
        confirmedAuthor = null;
      }

      const effectiveRawContent = input.copiedArticleText || extractRes.rawContent;
      extractedMetaForPrompt = {
        url: extractRes.url || targetUrlToExtract,
        usable: parsedArticle.usable,
        title: parsedArticle.title,
        urlKeywords,
        confirmedAuthor,
        authorSource,
        rawContent: parsedArticle.usable ? effectiveRawContent : undefined,
        isUserCopiedText: Boolean(input.copiedArticleText),
      };
    }

    const topicQuery =
      parsedArticle.topicQuery ||
      buildFallbackTopicQuery(input, parsedArticle.title, urlKeywords);
    const authorQuery = buildAuthorQuery(input, confirmedAuthor, targetUrlToExtract);

    const [topicResults, authorResults] = await Promise.all([
      runTavilySearch(topicQuery),
      authorQuery ? runTavilySearch(authorQuery) : Promise.resolve(null),
    ]);

    const searchQueries = [topicQuery];
    if (authorQuery) searchQueries.push(authorQuery);

    const prompt = formatUserAnalysisPrompt(
      input,
      extractedMetaForPrompt,
      topicResults,
      authorResults
    );
    const response = await generatePureGemini(ai, prompt, buildAnalyzeSystemInstruction());

    const rawMarkdown = (response.text ?? "").trim();
    if (!rawMarkdown) {
      sendJson(res, 502, {
        error: "Model nevrátil žádný text analýzy. Zkuste prosím dotaz upřesnit.",
      });
      return;
    }

    const sections = parseAnalysisSections(rawMarkdown);

    const seenUrls = new Set<string>();
    const groundingSources: GroundingSource[] = [];
    if (targetUrlToExtract && isValidHttpUrl(targetUrlToExtract)) {
      seenUrls.add(targetUrlToExtract);
      groundingSources.push({
        title: parsedArticle.title || extractDomain(targetUrlToExtract) || targetUrlToExtract,
        uri: targetUrlToExtract,
      });
    }
    for (const item of [...topicResults, ...(authorResults ?? [])]) {
      if (!seenUrls.has(item.url)) {
        seenUrls.add(item.url);
        groundingSources.push({ title: item.title, uri: item.url });
      }
    }

    incrementLocalMonthlyCount();
    const updatedUsage = await getMonthlyUsageStatus();

    sendJson(res, 200, {
      rawMarkdown,
      sections,
      groundingSources,
      searchQueries,
      analyzedAt: new Date().toISOString(),
      usage: updatedUsage,
      extractedMeta: targetUrlToExtract
        ? {
            url: targetUrlToExtract,
            extracted: Boolean(parsedArticle.usable || extractedMetaForPrompt?.title),
            fullTextExtracted: Boolean(parsedArticle.usable),
            title: parsedArticle.title ?? undefined,
            authorName: confirmedAuthor ?? undefined,
            urlKeywords: urlKeywords || undefined,
          }
        : undefined,
    });
  } catch (err) {
    console.error("Error in /api/analyze:", err);
    const mapped = mapApiErrorMessage(err);
    sendJson(res, mapped.status, { error: mapped.message });
  }
}

export async function handleChat(req: HttpReq, res: HttpRes): Promise<void> {
  try {
    const rawBody = await readJsonBody(req);
    const body = rawBody as {
      analysisInput?: unknown;
      initialAnalysisMarkdown?: unknown;
      messages?: Array<{ role?: unknown; text?: unknown }>;
      userMessage?: unknown;
    };

    const userMessage =
      typeof body?.userMessage === "string" ? body.userMessage.trim() : "";
    const initialAnalysisMarkdown =
      typeof body?.initialAnalysisMarkdown === "string"
        ? body.initialAnalysisMarkdown.trim()
        : "";

    if (!userMessage) {
      sendJson(res, 400, { error: "Napište prosím svou zprávu nebo odpověď." });
      return;
    }

    const validated = parseAndValidateInput(body?.analysisInput);
    if (validated.error || !validated.data || !initialAnalysisMarkdown) {
      sendJson(res, 400, {
        error: "Chybí kontext předchozí analýzy. Spusťte prosím novou analýzu.",
      });
      return;
    }

    const initialPrompt = formatUserAnalysisPrompt(validated.data);

    const contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [
      { role: "user", parts: [{ text: initialPrompt }] },
      { role: "model", parts: [{ text: initialAnalysisMarkdown }] },
    ];

    if (Array.isArray(body?.messages)) {
      for (const msg of body.messages.slice(-20)) {
        const role = msg?.role === "model" ? "model" : msg?.role === "user" ? "user" : null;
        const text = typeof msg?.text === "string" ? msg.text.trim() : "";
        if (role && text) {
          contents.push({ role, parts: [{ text }] });
        }
      }
    }

    contents.push({ role: "user", parts: [{ text: userMessage }] });

    const ai = getAiClient();
    const response = await generatePureGemini(ai, contents, CHAT_SYSTEM_INSTRUCTION);

    const reply = (response.text ?? "").trim();
    if (!reply) {
      sendJson(res, 502, {
        error: "Model nevrátil odpověď. Zkuste prosím zprávu odeslat znovu.",
      });
      return;
    }

    sendJson(res, 200, {
      reply,
      groundingSources: [],
    });
  } catch (err) {
    console.error("Error in /api/chat:", err);
    const mapped = mapApiErrorMessage(err);
    sendJson(res, mapped.status, { error: mapped.message });
  }
}
