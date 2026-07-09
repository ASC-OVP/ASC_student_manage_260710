"use client";

import { submitTaskAction, updateTaskChecklistItemAction, updateTaskStatus } from "@/features/tasks/actions/taskActions";
import type { CSSProperties } from "react";
import { useRef, useState } from "react";

export default function ChecklistAutoSubmit({
  itemId,
  taskId,
  title,
  done = false,
  disabled,
  mode = "checklist",
  badge,
  displayDone,
  onDoneChange,
  size = "normal",
}: {
  itemId?: string;
  taskId: string;
  title: string;
  done?: boolean;
  disabled?: boolean;
  mode?: "checklist" | "task";
  badge?: string;
  displayDone?: boolean;
  onDoneChange?: (done: boolean) => void;
  size?: "normal" | "large";
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [fallbackDone, setFallbackDone] = useState(done);
  const [initialDoneForPosition] = useState(done);
  const isDone = displayDone ?? fallbackDone;
  const isTaskLine = mode === "task";
  const action = isTaskLine ? (done ? updateTaskStatus : submitTaskAction) : updateTaskChecklistItemAction;
  const isLarge = size === "large";

  return (
    <form
      ref={formRef}
      action={action}
      style={{
        ...row,
        ...(isLarge ? largeRow : null),
        ...(initialDoneForPosition ? donePosition : null),
        ...(isDone ? doneRow : null),
        ...(disabled ? disabledRow : null),
      }}
    >
      {mode === "checklist" && <input type="hidden" name="itemId" value={itemId ?? ""} />}
      <input type="hidden" name="taskId" value={taskId} />
      {mode === "task" && done && <input type="hidden" name="status" value="TODO" />}
      {mode === "task" && done && <input type="hidden" name="memo" value="업무 완료 취소" />}
      {mode === "task" && !done && <input type="hidden" name="content" value="업무 완료 처리" />}
      {mode === "task" && <input type="hidden" name="from" value="/tasks" />}
      <span style={isLarge ? largeCheckboxWrap : checkboxWrap}>
        <input
          type="checkbox"
          name="isDone"
          aria-label={title}
          disabled={disabled}
          checked={isDone}
          style={{ ...checkbox, ...(isLarge ? largeCheckbox : null), ...(disabled ? disabledCheckbox : null) }}
          onChange={(event) => {
            const nextDone = event.currentTarget.checked;
            setFallbackDone(nextDone);
            onDoneChange?.(nextDone);
            window.requestAnimationFrame(() => formRef.current?.requestSubmit());
          }}
        />
        <span aria-hidden="true" style={{ ...checkboxMark, ...(isLarge ? largeCheckboxMark : null), ...(isDone ? checkboxMarkChecked : null) }}>
          {isDone ? "\u2713" : ""}
        </span>
      </span>
      <span style={{ ...titleStyle, ...(isLarge ? largeTitleStyle : null), ...(isDone ? doneTitle : null) }}>{title}</span>
      {badge && <span style={{ ...badgeStyle, ...(isLarge ? largeBadgeStyle : null) }}>{badge}</span>}
    </form>
  );
}

const row: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "20px minmax(0, 1fr) auto",
  gap: 7,
  alignItems: "center",
  minWidth: 0,
  minHeight: 30,
  borderRadius: 0,
  padding: "3px 0",
  fontSize: 14,
  lineHeight: 1.35,
  background: "transparent",
  borderBottom: "1px solid var(--asc-row-divider)",
  transition: "background 140ms ease, box-shadow 140ms ease, opacity 140ms ease",
};

const largeRow: CSSProperties = {
  gridTemplateColumns: "24px minmax(0, 1fr) auto",
  gap: 9,
  minHeight: 36,
  padding: "5px 0",
  fontSize: 15,
  lineHeight: 1.35,
};

const donePosition: CSSProperties = {
  order: 2,
};

const doneRow: CSSProperties = {
  opacity: 0.78,
};

const disabledRow: CSSProperties = {
  opacity: 0.56,
};

const titleStyle: CSSProperties = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

const largeTitleStyle: CSSProperties = {
  fontWeight: 850,
};

const doneTitle: CSSProperties = {
  color: "var(--asc-text-muted)",
  textDecoration: "line-through",
  textDecorationThickness: 2,
  textDecorationColor: "var(--asc-text-soft)",
};

const checkboxWrap: CSSProperties = {
  position: "relative",
  width: 16,
  height: 16,
  display: "inline-grid",
  placeItems: "center",
};

const largeCheckboxWrap: CSSProperties = {
  ...checkboxWrap,
  width: 20,
  height: 20,
};

const checkbox: CSSProperties = {
  position: "absolute",
  inset: 0,
  width: 16,
  height: 16,
  margin: 0,
  opacity: 0,
  cursor: "pointer",
};

const largeCheckbox: CSSProperties = {
  width: 20,
  height: 20,
};

const disabledCheckbox: CSSProperties = {
  cursor: "not-allowed",
};

const checkboxMark: CSSProperties = {
  width: 16,
  height: 16,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  borderWidth: 1,
  borderStyle: "solid",
  borderColor: "var(--asc-border-strong)",
  borderRadius: 4,
  background: "var(--asc-surface)",
  color: "transparent",
  fontSize: 12,
  fontWeight: 950,
  lineHeight: 1,
  pointerEvents: "none",
};

const largeCheckboxMark: CSSProperties = {
  width: 20,
  height: 20,
  borderRadius: 5,
  fontSize: 13,
};

const checkboxMarkChecked: CSSProperties = {
  borderColor: "var(--asc-success)",
  background: "var(--asc-success)",
  color: "#fff",
};

const badgeStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  height: 22,
  borderRadius: 6,
  background: "var(--asc-primary-soft)",
  color: "var(--asc-primary-hover)",
  padding: "0 7px",
  fontSize: 12,
  fontWeight: 950,
  whiteSpace: "nowrap",
};

const largeBadgeStyle: CSSProperties = {
  height: 26,
  padding: "0 9px",
  fontSize: 13,
};
