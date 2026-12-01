"use client";

import React from "react";

const TOKEN_REGEX =
  /(\*\*[^*]+\*\*|`[^`]+`|\bCI-\d+\b|\b(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}\b|\b(?:\d{1,3}\.){3}\d{1,3}\b)/g;

function renderInlineTokens(text: string): React.ReactNode[] {
  const parts = text.split(TOKEN_REGEX);
  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      const inner = part.slice(2, -2);
      return (
        <strong key={idx} className="font-semibold text-default">
          {renderInlineTokens(inner)}
        </strong>
      );
    }

    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="font-mono text-[11.5px] px-1.5 py-0.5 rounded bg-surface/80 dark:bg-overlay text-primary font-medium border border-border/60"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    if (
      /^CI-\d+$/.test(part) ||
      /^(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/.test(part) ||
      /^(?:\d{1,3}\.){3}\d{1,3}$/.test(part)
    ) {
      return (
        <span
          key={idx}
          className="font-mono text-[11.5px] px-1 py-0.5 rounded bg-surface/70 dark:bg-overlay text-default font-medium"
        >
          {part}
        </span>
      );
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function MarkdownText({ content }: { content: string }) {
  const lines = content.split("\n");
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyBase: string) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={keyBase} className="my-1.5 space-y-1 pl-4 list-disc marker:text-primary/80">
        {listItems.map((item, i) => (
          <li key={i} className="text-[13px] leading-relaxed text-default">
            {renderInlineTokens(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      listItems.push(trimmed.slice(2));
    } else {
      flushList(`list-${idx}`);
      if (trimmed.length === 0) {
        blocks.push(<div key={`sp-${idx}`} className="h-1.5" />);
      } else {
        blocks.push(
          <p key={`p-${idx}`} className="text-[13px] leading-relaxed text-default">
            {renderInlineTokens(line)}
          </p>
        );
      }
    }
  });

  flushList("list-end");

  return <div className="space-y-0.5">{blocks}</div>;
}
