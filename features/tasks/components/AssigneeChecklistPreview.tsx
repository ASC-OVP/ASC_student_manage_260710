"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import ChecklistAutoSubmit from "./ChecklistAutoSubmit";

type PreviewItem = {
  id: string;
  title: string;
  done: boolean;
  taskId: string;
  kind: "checklist" | "task";
  itemId?: string;
  badge?: string;
};

export default function AssigneeChecklistPreview({
  items,
  hideCompletedItems,
  disabled,
  emptyLabel,
  size = "normal",
}: {
  items: PreviewItem[];
  hideCompletedItems: boolean;
  disabled: boolean;
  emptyLabel: string;
  size?: "normal" | "large";
}) {
  const [doneOverrides, setDoneOverrides] = useState<Record<string, boolean>>({});
  const [itemOrder] = useState(() => items.map((item) => item.id));
  const itemOrderIndex = new Map<string, number>();
  itemOrder.forEach((id, index) => itemOrderIndex.set(id, index));
  const visibleItems = items
    .filter((item) => {
      const hasOverride = Object.prototype.hasOwnProperty.call(doneOverrides, item.id);
      const effectiveDone = hasOverride ? doneOverrides[item.id] : item.done;
      return !hideCompletedItems || !effectiveDone || hasOverride;
    })
    .sort((a, b) => (itemOrderIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (itemOrderIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER));

  function setDisplayDone(id: string, done: boolean) {
    setDoneOverrides((current) => ({ ...current, [id]: done }));
  }

  if (visibleItems.length === 0) {
    return <span style={emptyInline}>{emptyLabel}</span>;
  }

  return (
    <>
      {visibleItems.map((item) => (
        <ChecklistAutoSubmit
          key={item.id}
          itemId={item.itemId}
          taskId={item.taskId}
          title={item.title}
          done={item.done}
          displayDone={doneOverrides[item.id] ?? item.done}
          mode={item.kind}
          badge={item.badge}
          disabled={disabled}
          size={size}
          onDoneChange={(done) => setDisplayDone(item.id, done)}
        />
      ))}
    </>
  );
}

const emptyInline: CSSProperties = {
  display: "grid",
  placeItems: "center",
  alignSelf: "stretch",
  justifySelf: "stretch",
  color: "var(--asc-text-muted)",
  fontSize: 14,
  fontWeight: 850,
};
