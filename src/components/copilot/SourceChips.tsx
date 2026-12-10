"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, Briefcase, Server, Shield, ShieldCheck } from "lucide-react";
import type { CopilotSourceChip } from "@/lib/copilot/types";

interface SourceChipsProps {
  sources?: CopilotSourceChip[];
}

export function SourceChips({ sources }: SourceChipsProps) {
  if (!sources || sources.length === 0) return null;

  const iconForKind = (kind: CopilotSourceChip["kind"]) => {
    switch (kind) {
      case "dq":
        return <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" aria-hidden="true" />;
      case "campaign":
        return <ShieldCheck className="w-3 h-3 text-emerald-500 shrink-0" aria-hidden="true" />;
      case "service":
        return <Briefcase className="w-3 h-3 text-primary shrink-0" aria-hidden="true" />;
      case "role":
        return <Shield className="w-3 h-3 text-primary shrink-0" aria-hidden="true" />;
      default:
        return <Server className="w-3 h-3 text-primary shrink-0" aria-hidden="true" />;
    }
  };

  return (
    <div className="space-y-1" data-testid="copilot-source-chips">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted block">
        Sources
      </span>
      <div className="flex flex-wrap gap-1.5">
        {sources.map((src) => (
          <Link
            key={`${src.kind}-${src.id}`}
            href={src.href}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface dark:bg-raised hover:bg-selected dark:hover:bg-overlay border border-border dark:ring-1 dark:ring-white/10 text-[11px] font-mono text-secondary hover:text-primary transition-colors max-w-[200px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            title={`Open ${src.label}`}
          >
            {iconForKind(src.kind)}
            <span className="truncate">{src.label}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
