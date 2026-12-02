"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Node, Edge } from "@xyflow/react";
import { AlertTriangle, ExternalLink, GitMerge, X } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Badge,
  Button,
} from "@/components/ui";
import { CIItem, CIRelationship, DiscoverySource, ReconciliationRule } from "@/types/cmdb";
import {
  buildRuleImpactGraphModel,
  RuleReviewQueueRef,
} from "@/lib/cmdb/ruleImpactGraph";
import { DependencyCanvas } from "./DependencyCanvas";
import {
  RuleClassNode,
  RuleHubNode,
  RuleImpactEdge,
  RuleServiceNode,
  RuleSourceNode,
} from "./RuleImpactNodes";

const ruleNodeTypes = {
  ruleSource: RuleSourceNode,
  ruleHub: RuleHubNode,
  ruleClass: RuleClassNode,
  ruleService: RuleServiceNode,
};

const ruleEdgeTypes = {
  ruleEdge: RuleImpactEdge,
};

interface RuleImpactGraphProps {
  rule: ReconciliationRule;
  availableRules: ReconciliationRule[];
  onSelectRule: (ruleId: string) => void;
  isUnsavedPreview: boolean;
  cis: CIItem[];
  relationships: CIRelationship[];
  discoverySources?: DiscoverySource[];
  reviewQueue?: RuleReviewQueueRef[];
}

export function RuleImpactGraph({
  rule,
  availableRules,
  onSelectRule,
  isUnsavedPreview,
  cis,
  relationships,
  discoverySources = [],
  reviewQueue = [],
}: RuleImpactGraphProps) {
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [showClassPopover, setShowClassPopover] = useState(false);

  // Reset node selection when switching between rules
  useEffect(() => {
    setSelectedSourceId(null);
    setShowClassPopover(false);
  }, [rule.id]);

  const model = useMemo(
    () =>
      buildRuleImpactGraphModel({
        rule,
        cis,
        relationships,
        discoverySources,
        reviewQueue,
      }),
    [rule, cis, relationships, discoverySources, reviewQueue]
  );

  const nodes = useMemo<Node[]>(() => {
    const out: Node[] = [];
    const hasSourceHighlight = selectedSourceId !== null;

    model.sources.forEach((src) => {
      out.push({
        id: src.id,
        type: "ruleSource",
        position: { x: 0, y: 0 },
        data: {
          model: src,
          isSelected: selectedSourceId === src.id,
          isFaded: hasSourceHighlight && selectedSourceId !== src.id,
          onSelectSource: (id: string) => {
            setShowClassPopover(false);
            setSelectedSourceId((prev) => (prev === id ? null : id));
          },
        },
      });
    });

    out.push({
      id: model.hub.id,
      type: "ruleHub",
      position: { x: 0, y: 0 },
      data: {
        model: model.hub,
        isFaded: false,
      },
    });

    if (model.targetClassNode) {
      out.push({
        id: model.targetClassNode.id,
        type: "ruleClass",
        position: { x: 0, y: 0 },
        data: {
          model: model.targetClassNode,
          isSelected: showClassPopover,
          isFaded: hasSourceHighlight,
          onSelectClass: () => {
            setSelectedSourceId(null);
            setShowClassPopover((prev) => !prev);
          },
        },
      });
    }

    model.impactedServices.forEach((svc) => {
      out.push({
        id: svc.id,
        type: "ruleService",
        position: { x: 0, y: 0 },
        data: {
          model: svc,
          isFaded: hasSourceHighlight,
        },
      });
    });

    return out;
  }, [model, selectedSourceId, showClassPopover]);

  const edges = useMemo<Edge[]>(() => {
    const hasSourceHighlight = selectedSourceId !== null;
    return model.edges.map((e) => {
      const isHighlighted = hasSourceHighlight && e.source === selectedSourceId;
      const isFaded = hasSourceHighlight && e.source !== selectedSourceId;
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: "right",
        targetHandle: "left",
        type: "ruleEdge",
        data: {
          edgeStyle: e.edgeStyle,
          label: e.label,
          isHighlighted,
          isFaded,
        },
      };
    });
  }, [model.edges, selectedSourceId]);

  const fitTriggerKey = `${rule.id}|${rule.sourcePriority.join(",")}|${rule.identifierAttributes.join(",")}`;

  const headerStrip = (
    <div className="absolute top-3 left-3 z-10 pointer-events-none flex items-center gap-2 flex-wrap max-w-[75%]">
      <div className="flex items-center gap-2 bg-surface/90 dark:bg-overlay/90 backdrop-blur-md px-3 py-1 rounded-full border border-border text-[10px] font-mono text-text-muted shadow-xs">
        <span className="font-semibold text-text-secondary">Sources (Left)</span>
        <span>&rarr;</span>
        <span className="font-semibold text-primary">Rule Hub (Center)</span>
        <span>&rarr;</span>
        <span className="font-semibold text-text-secondary">CI Class &amp; Services (Right)</span>
      </div>
    </div>
  );

  const classOverlay =
    showClassPopover && model.targetClassNode ? (
      <div
        className="absolute top-14 right-3 z-30 w-72 rounded-xl bg-surface dark:bg-overlay border border-border-strong shadow-dropdown p-3.5 text-xs space-y-3"
        role="dialog"
        aria-label={`${model.targetClassNode.ciClass} rule match summary`}
      >
        <div className="flex items-start justify-between gap-2 border-b border-border pb-2">
          <div>
            <span className="font-mono text-[10px] font-bold text-primary">
              {rule.id} &bull; {model.targetClassNode.ciClass}
            </span>
            <h4 className="font-bold text-sm text-text-default">Class Match Breakdown</h4>
          </div>
          <button
            type="button"
            onClick={() => setShowClassPopover(false)}
            className="p-1 rounded hover:bg-sunken text-text-muted hover:text-text-default"
            aria-label="Close summary popover"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="p-2 rounded-lg bg-sunken border border-border">
            <span className="font-mono font-bold text-sm text-text-default block">
              {model.targetClassNode.matchedCount}
            </span>
            <span className="text-[10px] text-text-muted">Matched CIs</span>
          </div>
          <div className="p-2 rounded-lg bg-sunken border border-border">
            <span className="font-mono font-bold text-sm text-primary block">
              {model.targetClassNode.wouldUpdateCount}
            </span>
            <span className="text-[10px] text-text-muted">Would update</span>
          </div>
          <div className="p-2 rounded-lg bg-sunken border border-border">
            <span className="font-mono font-bold text-sm text-warning block">
              {model.targetClassNode.needsReviewCount}
            </span>
            <span className="text-[10px] text-text-muted">Needs review</span>
          </div>
        </div>

        {model.targetClassNode.matchedCiPreviews.length > 0 && (
          <div className="space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Sample Matched CIs
            </span>
            <div className="space-y-1 max-h-28 overflow-y-auto">
              {model.targetClassNode.matchedCiPreviews.map((ci) => (
                <Link
                  key={ci.id}
                  href={`/cis/${ci.id}`}
                  className="flex items-center justify-between px-2 py-1 rounded bg-sunken/70 hover:bg-sunken border border-border/60 transition-colors"
                >
                  <span className="truncate font-medium text-text-default max-w-[165px]">
                    {ci.name}
                  </span>
                  <span className="font-mono text-[10px] text-text-muted">{ci.id}</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        <Link
          href={`/cis?ciClass=${encodeURIComponent(model.targetClassNode.ciClass)}`}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-button bg-primary text-white hover:bg-primary/90 text-xs font-semibold transition-colors"
        >
          <span>Open Configuration Items ({model.targetClassNode.ciClass})</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>
    ) : null;

  return (
    <Card className="border border-border bg-surface shadow-card overflow-hidden">
      <CardHeader className="bg-surface/50 py-3 px-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <GitMerge className="w-4 h-4 text-primary shrink-0" />
            <CardTitle className="text-sm font-bold text-foreground">
              Rule Impact Graph
            </CardTitle>
            <Badge variant="info" size="sm">
              LIVE PREVIEW
            </Badge>
            {isUnsavedPreview && (
              <Badge variant="warning" size="sm">
                Preview - unsaved
              </Badge>
            )}
          </div>
          <CardDescription className="text-xs text-muted">
            Inspect how{" "}
            <span className="font-mono font-semibold text-foreground">{rule.id}</span> reconciles
            upstream discovery precedence into{" "}
            <span className="font-semibold text-foreground">{rule.ciClass}</span> CIs and downstream
            business services.
          </CardDescription>
        </div>

        {/* Rule Switcher */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <label
            htmlFor="rule-impact-selector"
            className="text-[11px] font-semibold text-muted uppercase tracking-wider"
          >
            Rule:
          </label>
          <select
            id="rule-impact-selector"
            value={rule.id}
            onChange={(e) => onSelectRule(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-elevated border border-border text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            {availableRules.map((r) => (
              <option key={r.id} value={r.id}>
                {r.id} — {r.ciClass} ({r.name})
              </option>
            ))}
          </select>
        </div>
      </CardHeader>

      <CardContent className="p-3 space-y-2.5">
        <div className="relative">
          <DependencyCanvas
            nodes={nodes}
            edges={edges}
            hubId={model.hub.id}
            nodeTypes={ruleNodeTypes}
            edgeTypes={ruleEdgeTypes}
            layoutOptions={{
              nodeWidth: 168,
              nodeHeight: 112,
              hubWidth: 230,
              hubHeight: 145,
              nodesep: 28,
              ranksep: 105,
            }}
            headerStrip={headerStrip}
            overlaySlot={classOverlay}
            themeVariant="surface"
            heightClassName="h-[440px] min-h-[380px]"
            showZoomToolbar={true}
            showControls={false}
            showMiniMap={false}
            centerOnHub={false}
            defaultZoom={0.95}
            fitTriggerKey={fitTriggerKey}
            onPaneClick={() => {
              setSelectedSourceId(null);
              setShowClassPopover(false);
            }}
          />

          {model.hasZeroMatches && (
            <div className="pointer-events-none absolute bottom-4 right-4 z-20 max-w-xs rounded-lg bg-surface/95 dark:bg-overlay/95 border border-warning/40 p-3 text-xs shadow-card flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-text-default">0 CIs matched in dry-run</p>
                <p className="text-[11px] text-text-muted mt-0.5">
                  No inventory CIs matched <span className="font-semibold">{rule.ciClass}</span> with
                  the configured identification keys.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Small Edge Legend Row + Interaction Hint */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-text-secondary">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-[#64748B] shrink-0" />
              <span>Solid = Manual</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 border-b-2 border-dashed border-[#3B82F6] animate-pulse shrink-0" />
              <span>Dashed animated = Discovered</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 border-b-2 border-dotted border-[#F59E0B] shrink-0" />
              <span>Dotted = Pending review / conflict</span>
            </span>
          </div>

          <span className="text-text-muted">
            Click a source to highlight its path &bull; Click the CI class node for CI links
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
