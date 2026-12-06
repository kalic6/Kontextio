import React from "react";
import { ExternalLink } from "lucide-react";

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function renderInlineTokens(text: string): React.ReactNode[] {
  const tokenRegex =
    /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|(https?:\/\/[^\s<>()]+))/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    if (match[2] && match[3]) {
      const label = match[2];
      const href = match[3];
      if (isSafeHttpUrl(href)) {
        nodes.push(
          <a
            key={`link-${keyCounter++}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#0C1E34] underline decoration-[#10B981] decoration-2 underline-offset-2 hover:text-[#16365C] break-words"
          >
            <span>{label}</span>
            <ExternalLink className="inline h-3.5 w-3.5 shrink-0 text-[#065F46]" aria-hidden="true" />
          </a>
        );
      } else {
        nodes.push(label);
      }
    } else if (match[4]) {
      nodes.push(
        <code
          key={`code-${keyCounter++}`}
          className="rounded bg-[#F4F7FA] px-1.5 py-0.5 font-mono text-[0.875em] text-[#0C1E34]"
        >
          {match[4]}
        </code>
      );
    } else if (match[5]) {
      nodes.push(
        <strong key={`bold-${keyCounter++}`} className="font-semibold text-[#0C1E34]">
          {match[5]}
        </strong>
      );
    } else if (match[6]) {
      nodes.push(
        <em key={`italic-${keyCounter++}`} className="italic">
          {match[6]}
        </em>
      );
    } else if (match[7]) {
      const rawUrl = match[7].replace(/[.,;:!?]+$/, "");
      const trailingPunctuation = match[7].slice(rawUrl.length);
      if (isSafeHttpUrl(rawUrl)) {
        nodes.push(
          <React.Fragment key={`autolink-${keyCounter++}`}>
            <a
              href={rawUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#0C1E34] underline decoration-[#78C0E0] decoration-2 underline-offset-2 hover:text-[#16365C] break-all"
            >
              <span>{rawUrl}</span>
              <ExternalLink className="inline h-3.5 w-3.5 shrink-0 text-[#065F46]" aria-hidden="true" />
            </a>
            {trailingPunctuation}
          </React.Fragment>
        );
      } else {
        nodes.push(match[7]);
      }
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

interface MarkdownContentProps {
  content: string;
  className?: string;
}

export function MarkdownContent({ content, className = "" }: MarkdownContentProps) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const elements: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Subheadings
    if (/^#{1,4}\s+/.test(trimmed)) {
      const headingText = trimmed.replace(/^#{1,4}\s+/, "");
      elements.push(
        <h4
          key={`h-${blockKey++}`}
          className="mt-4 mb-1.5 text-base font-semibold text-[#0C1E34]"
        >
          {renderInlineTokens(headingText)}
        </h4>
      );
      i++;
      continue;
    }

    // Unordered lists (- or *)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i++;
      }
      elements.push(
        <ul key={`ul-${blockKey++}`} className="my-2.5 space-y-2 pl-5 list-disc marker:text-[#10B981]">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed text-[#334155]">
              {renderInlineTokens(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered lists (1. 2. ...)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i++;
      }
      elements.push(
        <ol key={`ol-${blockKey++}`} className="my-2.5 space-y-2 pl-5 list-decimal marker:font-semibold marker:text-[#0C1E34]">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed text-[#334155]">
              {renderInlineTokens(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Blockquotes
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      elements.push(
        <blockquote
          key={`bq-${blockKey++}`}
          className="my-3 rounded-xl border border-[#D5E2EC] bg-[#F4F7FA] px-4 py-3 text-[#1E293B] italic"
        >
          {renderInlineTokens(quoteLines.join(" "))}
        </blockquote>
      );
      continue;
    }

    // Regular paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim()) &&
      !/^>\s?/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }

    elements.push(
      <p key={`p-${blockKey++}`} className="my-2.5 leading-[1.7] text-[#334155]">
        {renderInlineTokens(paraLines.join(" "))}
      </p>
    );
  }

  return (
    <div className={`font-[var(--font-prose)] text-[15.5px] ${className}`}>
      {elements}
    </div>
  );
}
