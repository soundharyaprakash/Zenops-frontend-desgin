"use client";

import React, { useMemo, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, X } from "lucide-react";
import { cn } from "../../utils";
import {
  SortableChipItem,
  reorderChipItems,
} from "../../lib/cmdb/reconciliationReorder";

export type { SortableChipItem };

export interface SortableChipListProps {
  items: SortableChipItem[];
  onReorder: (newItems: SortableChipItem[]) => void;
  disabled?: boolean;
  variant: "key" | "source";
  showRank?: boolean;
  onRemove?: (id: string) => void;
  canRemove?: boolean;
  trailingSlot?: React.ReactNode;
  listLabel?: string;
}

function getStatusDotClass(status?: string): string | null {
  if (!status) return null;
  if (status === "Healthy") return "bg-emerald-500";
  if (status === "Failed") return "bg-rose-500";
  if (status === "Late") return "bg-amber-500";
  if (status === "Paused") return "bg-neutral";
  return "bg-text-muted";
}

interface ChipContentProps {
  item: SortableChipItem;
  rank: number;
  variant: "key" | "source";
  showRank: boolean;
  disabled: boolean;
  isOverlay?: boolean;
  showRemove: boolean;
  onRemove?: (id: string) => void;
}

function ChipContent({
  item,
  rank,
  variant,
  showRank,
  disabled,
  isOverlay = false,
  showRemove,
  onRemove,
}: ChipContentProps) {
  const statusDot = variant === "source" ? getStatusDotClass(item.meta?.status) : null;

  return (
    <>
      {!disabled && (
        <GripVertical
          className="w-3.5 h-3.5 text-text-muted shrink-0 opacity-75 group-hover:opacity-100"
          aria-hidden="true"
        />
      )}

      {showRank && (
        <span
          className={cn(
            "w-5 h-5 rounded-full text-[10px] font-bold font-mono inline-flex items-center justify-center shrink-0 tabular-nums",
            variant === "key"
              ? "bg-primary/15 text-primary"
              : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
          )}
        >
          {rank}
        </span>
      )}

      {statusDot && (
        <span
          className={cn("w-2 h-2 rounded-full shrink-0", statusDot)}
          title={`Connector status: ${item.meta?.status}`}
          aria-label={`Connector status ${item.meta?.status}`}
        />
      )}

      <span
        className={cn(
          "text-xs whitespace-nowrap",
          variant === "key" ? "font-mono text-text-default" : "font-medium text-text-default"
        )}
      >
        {item.label}
      </span>

      {!disabled && !isOverlay && showRemove && onRemove && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(item.id);
          }}
          className="ml-0.5 p-0.5 rounded-full text-text-muted hover:text-danger hover:bg-danger/10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity shrink-0"
          aria-label={`Remove ${item.label}`}
          title={`Remove ${item.label}`}
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </>
  );
}

interface SortableChipProps {
  item: SortableChipItem;
  rank: number;
  variant: "key" | "source";
  showRank: boolean;
  disabled: boolean;
  showRemove: boolean;
  onRemove?: (id: string) => void;
}

function SortableChip({
  item,
  rank,
  variant,
  showRank,
  disabled,
  showRemove,
  onRemove,
}: SortableChipProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id, disabled });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  if (disabled) {
    return (
      <div
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border border-border dark:ring-1 dark:ring-white/10 bg-sunken/70 dark:bg-raised px-3 py-1.5 text-xs select-none cursor-default"
        )}
      >
        <ChipContent
          item={item}
          rank={rank}
          variant={variant}
          showRank={showRank}
          disabled={true}
          showRemove={false}
        />
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={cn(
        "group inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs select-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        isDragging
          ? "border-dashed border-primary/60 bg-primary/5 [&>*]:opacity-0 cursor-grabbing"
          : "border-border dark:ring-1 dark:ring-white/10 bg-sunken/70 dark:bg-raised hover:border-primary/50 dark:hover:ring-primary/50 cursor-grab active:cursor-grabbing shadow-2xs"
      )}
      aria-label={`${item.label}, position ${rank}. Press Space to reorder.`}
    >
      <ChipContent
        item={item}
        rank={rank}
        variant={variant}
        showRank={showRank}
        disabled={false}
        showRemove={showRemove}
        onRemove={onRemove}
      />
    </div>
  );
}

export function SortableChipList({
  items,
  onReorder,
  disabled = false,
  variant,
  showRank = true,
  onRemove,
  canRemove = true,
  trailingSlot,
  listLabel = "Priority list",
}: SortableChipListProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>("");

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const itemIds = useMemo(() => items.map((i) => i.id), [items]);
  const activeIndex = activeId ? items.findIndex((i) => i.id === activeId) : -1;
  const activeItem = activeIndex >= 0 ? items[activeIndex] : null;

  const findLabel = (id: string | number) =>
    items.find((i) => i.id === String(id))?.label || String(id);
  const findPos = (id: string | number) =>
    items.findIndex((i) => i.id === String(id)) + 1;

  const handleDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    setActiveId(id);
    setLiveAnnouncement(
      `Picked up ${findLabel(id)} at position ${findPos(id)} of ${items.length}.`
    );
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (!over || active.id === over.id) {
      setLiveAnnouncement(`Dropped ${findLabel(active.id)}. Order unchanged.`);
      return;
    }

    const next = reorderChipItems(items, String(active.id), String(over.id));
    onReorder(next);
    const newPos = next.findIndex((i) => i.id === String(active.id)) + 1;
    setLiveAnnouncement(
      `Dropped ${findLabel(active.id)} at position ${newPos} of ${next.length}.`
    );
  };

  const handleDragCancel = () => {
    setActiveId(null);
    setLiveAnnouncement(`Reordering cancelled for ${listLabel}.`);
  };

  const announcements = useMemo(
    () => ({
      onDragStart({ active }: DragStartEvent) {
        return `Picked up ${findLabel(active.id)} in ${listLabel} at position ${findPos(active.id)} of ${items.length}. Use arrow keys to move, Space to drop.`;
      },
      onDragOver({ active, over }: { active: { id: string | number }; over: { id: string | number } | null }) {
        if (over) {
          return `${findLabel(active.id)} moved over position ${findPos(over.id)} of ${items.length}.`;
        }
        return `${findLabel(active.id)} is no longer over a droppable slot.`;
      },
      onDragEnd({ active, over }: DragEndEvent) {
        if (over) {
          return `${findLabel(active.id)} was dropped at position ${findPos(over.id)} of ${items.length}.`;
        }
        return `${findLabel(active.id)} was dropped.`;
      },
      onDragCancel({ active }: { active: { id: string | number } }) {
        return `Dragging cancelled. ${findLabel(active.id)} returned to position ${findPos(active.id)}.`;
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, listLabel]
  );

  return (
    <div className="space-y-2">
      {variant === "source" && (
        <div className="text-[11px] text-text-muted font-medium">
          Highest Priority &rarr; Lowest
        </div>
      )}

      <span className="sr-only" aria-live="polite">
        {liveAnnouncement}
      </span>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
        accessibility={{ announcements }}
      >
        <SortableContext items={itemIds} strategy={horizontalListSortingStrategy}>
          <div
            className="flex flex-wrap items-center gap-2"
            role="list"
            aria-label={listLabel}
          >
            {items.map((item, idx) => (
              <React.Fragment key={item.id}>
                <div role="listitem" className="inline-flex items-center">
                  <SortableChip
                    item={item}
                    rank={idx + 1}
                    variant={variant}
                    showRank={showRank}
                    disabled={disabled}
                    showRemove={Boolean(onRemove && canRemove)}
                    onRemove={onRemove}
                  />
                </div>
                {variant === "key" && idx < items.length - 1 && (
                  <span
                    className="text-xs text-text-muted font-semibold select-none px-0.5"
                    aria-hidden="true"
                  >
                    &rarr;
                  </span>
                )}
              </React.Fragment>
            ))}

            {!disabled && trailingSlot}
          </div>
        </SortableContext>

        <DragOverlay>
          {activeItem ? (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/60 bg-surface dark:bg-overlay px-2.5 py-1.5 text-xs shadow-lg scale-105 cursor-grabbing select-none">
              <ChipContent
                item={activeItem}
                rank={activeIndex + 1}
                variant={variant}
                showRank={showRank}
                disabled={false}
                isOverlay={true}
                showRemove={false}
              />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
