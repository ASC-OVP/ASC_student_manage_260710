"use client";

import type { CSSProperties, FormEvent } from "react";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { deleteRecurringTaskAction, deleteTaskAction } from "@/features/tasks/actions/taskActions";
import AssigneeAvatar from "./AssigneeAvatar";
import ChecklistAutoSubmit from "./ChecklistAutoSubmit";

type TaskScope = "all" | "general" | "recurring";
type TaskRange = "today" | "week" | "all";

export type AssigneeTaskModalRow = {
  assigneeId: string;
  name: string;
  roleLabel: string;
  totalCount: number;
  doneCount: number;
  openCount: number;
  overdueCount: number;
  todayDueCount: number;
  progress: number;
  tasks: Array<{
    id: string;
    title: string;
    status: string;
    done: boolean;
    type: string;
    workDateKey: string;
    dueLabel: string;
    contextLabel: string;
    isRecurring: boolean;
    recurringTaskId?: string;
    recurrenceLabel: string;
    description: string;
    checklistItems: Array<{
      id: string;
      taskId: string;
      itemId?: string;
      kind: "checklist" | "task";
      title: string;
      done: boolean;
      badge?: string;
    }>;
  }>;
};

export default function AssigneeTaskModal({ row, triggerSize = "normal" }: { row: AssigneeTaskModalRow; triggerSize?: "normal" | "large" }) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<TaskScope>("all");
  const [range, setRange] = useState<TaskRange>("today");
  const [doneOverrides, setDoneOverrides] = useState<Record<string, boolean>>({});
  const [taskOrder] = useState(() => [...row.tasks].sort(compareTasksForDisplay).map((task) => taskOrderKey(task)));
  const taskOrderIndex = new Map<string, number>();
  taskOrder.forEach((key, index) => taskOrderIndex.set(key, index));
  const todayKey = toYmd(new Date());
  const weekEndKey = addDaysKey(todayKey, 6);
  const rangeTasks = row.tasks.filter((task) => taskInRange(task.workDateKey, range, todayKey, weekEndKey));
  const generalCount = rangeTasks.filter((task) => !task.isRecurring).length;
  const recurringCount = rangeTasks.length - generalCount;
  const visibleTasks = rangeTasks
    .filter((task) => {
      if (scope === "general") return !task.isRecurring;
      if (scope === "recurring") return task.isRecurring;
      return true;
    })
    .sort((a, b) => (taskOrderIndex.get(taskOrderKey(a)) ?? Number.MAX_SAFE_INTEGER) - (taskOrderIndex.get(taskOrderKey(b)) ?? Number.MAX_SAFE_INTEGER));
  const rangeTotalCount = countWorkItems(rangeTasks);
  const rangeDoneCount = countDoneItems(rangeTasks, doneOverrides);
  const rangeOpenCount = Math.max(rangeTotalCount - rangeDoneCount, 0);
  const rangeTodayCount = rangeTasks.filter((task) => task.workDateKey === todayKey).length;
  const setDisplayDone = (id: string, done: boolean) => {
    setDoneOverrides((current) => ({ ...current, [id]: done }));
  };

  return (
    <>
      <button type="button" style={{ ...trigger, ...(triggerSize === "large" ? triggerLarge : null) }} onClick={() => setOpen(true)}>업무 보기</button>
      {open && (
        <div style={overlay}>
          <section style={modal} role="dialog" aria-modal="true" aria-label={`${row.name} 업무 보기`}>
            <header style={header}>
              <div style={profile}>
                <AssigneeAvatar seed={row.assigneeId} size={44} />
                <div>
                  <h2 style={title}>{row.name} {row.roleLabel}</h2>
                  <p style={desc}>표시 업무 {rangeTasks.length}건 · 미완료 {rangeOpenCount}건</p>
                </div>
              </div>
              <button type="button" aria-label="닫기" style={closeButton} onClick={() => setOpen(false)}>
                <Icon name="x" size={18} />
              </button>
            </header>

            <div style={summaryGrid}>
              <Summary label="전체 업무" value={`${rangeDoneCount}/${rangeTotalCount}`} />
              <Summary label="미완료" value={`${rangeOpenCount}건`} />
              <Summary label="오늘 업무" value={`${rangeTodayCount}건`} />
              <Summary label="정기 업무" value={`${recurringCount}건`} />
            </div>

            <div style={filterRow}>
              <div style={tabs} role="tablist" aria-label="업무 분류">
                <ScopeTab label="전체" count={rangeTasks.length} active={scope === "all"} onClick={() => setScope("all")} />
                <ScopeTab label="일반" count={generalCount} active={scope === "general"} onClick={() => setScope("general")} />
                <ScopeTab label="정기" count={recurringCount} active={scope === "recurring"} onClick={() => setScope("recurring")} />
              </div>
              <select
                aria-label="업무 기간"
                value={range}
                style={rangeSelect}
                onChange={(event) => {
                  setRange(event.currentTarget.value as TaskRange);
                  setScope("all");
                }}
              >
                <option value="today">오늘</option>
                <option value="week">7일</option>
                <option value="all">전체</option>
              </select>
            </div>

            <div style={taskList}>
              {visibleTasks.map((task) => {
                const taskDone = isTaskDone(task, doneOverrides);
                const deleteAction = task.isRecurring ? deleteRecurringTaskAction : deleteTaskAction;

                return (
                  <article key={`${task.id}:${task.recurringTaskId ?? "single"}`} style={{ ...taskCard, ...(taskDone ? taskCardDone : null), ...(task.isRecurring ? recurringTaskCard : null) }}>
                    <div style={taskHead}>
                      <div style={taskTitleBlock}>
                        <span style={taskTitleLine}>
                          <b style={taskDone ? doneHeading : undefined}>{task.title}</b>
                          {task.isRecurring && <span style={recurringBadge}>정기 업무</span>}
                        </span>
                        <p style={taskMeta}>{[task.contextLabel, task.dueLabel].filter(Boolean).join(" · ")}</p>
                        {task.isRecurring && <p style={taskMeta}>{task.recurrenceLabel}</p>}
                        {task.isRecurring && task.description && <p style={taskDesc}>{task.description}</p>}
                      </div>
                      <div style={taskActions}>
                        <span style={taskDone ? statusBadgeDone : statusBadge}>{taskDone ? "완료" : task.status}</span>
                        <form
                          action={deleteAction}
                          style={deleteForm}
                          onSubmit={(event) => confirmDelete(event, task.isRecurring)}
                        >
                          {task.isRecurring ? (
                            <input type="hidden" name="recurringTaskId" value={task.recurringTaskId ?? ""} />
                          ) : (
                            <input type="hidden" name="taskId" value={task.id} />
                          )}
                          <button type="submit" aria-label={task.isRecurring ? "정기 업무 삭제" : "업무 삭제"} style={deleteButton}>
                            <Icon name="x" size={15} />
                          </button>
                        </form>
                      </div>
                    </div>
                    <div style={checkList}>
                      {task.checklistItems.length > 0 ? (
                        task.checklistItems.map((item) => (
                          <ChecklistAutoSubmit
                            key={item.id}
                            itemId={item.itemId}
                            taskId={item.taskId}
                            title={item.title}
                            done={item.done}
                            displayDone={doneOverrides[item.id] ?? item.done}
                            mode={item.kind}
                            badge={item.badge}
                            onDoneChange={(done) => setDisplayDone(item.id, done)}
                          />
                        ))
                      ) : (
                        <span style={emptyText}>업무 항목이 없습니다.</span>
                      )}
                    </div>
                  </article>
                );
              })}
              {visibleTasks.length === 0 && <div style={emptyBox}>표시할 업무가 없습니다.</div>}
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function ScopeTab({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button type="button" role="tab" aria-selected={active} style={active ? tabActive : tab} onClick={onClick}>
      {label}
      <span style={tabCount}>{count}</span>
    </button>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div style={summaryItem}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function confirmDelete(event: FormEvent<HTMLFormElement>, isRecurring: boolean) {
  const message = isRecurring
    ? "정기 업무를 완전히 삭제합니다. 오늘 이후 생성될 정기 업무 설정까지 삭제됩니다. 계속할까요?"
    : "이 업무를 삭제할까요?";

  if (!window.confirm(message)) {
    event.preventDefault();
  }
}

function taskInRange(workDateKey: string, range: TaskRange, todayKey: string, weekEndKey: string) {
  if (range === "all") return true;
  if (range === "week") return workDateKey >= todayKey && workDateKey <= weekEndKey;
  return workDateKey === todayKey;
}

function isTaskDone(task: AssigneeTaskModalRow["tasks"][number], doneOverrides: Record<string, boolean> = {}) {
  if (task.checklistItems.length > 0) return task.checklistItems.every((item) => doneOverrides[item.id] ?? item.done);
  return task.done;
}

function taskOrderKey(task: AssigneeTaskModalRow["tasks"][number]) {
  return `${task.id}:${task.recurringTaskId ?? "single"}`;
}

function compareTasksForDisplay(a: AssigneeTaskModalRow["tasks"][number], b: AssigneeTaskModalRow["tasks"][number]) {
  return a.workDateKey.localeCompare(b.workDateKey) || Number(isTaskDone(a)) - Number(isTaskDone(b)) || a.title.localeCompare(b.title, "ko-KR");
}

function countWorkItems(tasks: AssigneeTaskModalRow["tasks"]) {
  return tasks.reduce((sum, task) => sum + Math.max(task.checklistItems.length, 1), 0);
}

function countDoneItems(tasks: AssigneeTaskModalRow["tasks"], doneOverrides: Record<string, boolean> = {}) {
  return tasks.reduce((sum, task) => {
    if (task.checklistItems.length === 0) return sum + (task.done ? 1 : 0);
    return sum + task.checklistItems.filter((item) => doneOverrides[item.id] ?? item.done).length;
  }, 0);
}

function addDaysKey(key: string, days: number) {
  const date = new Date(`${key}T00:00:00`);
  date.setDate(date.getDate() + days);
  return toYmd(date);
}

function toYmd(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const trigger: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  height: 34,
  border: "1px solid var(--asc-accent-border)",
  borderRadius: 6,
  background: "var(--asc-primary-soft)",
  color: "var(--asc-primary-hover)",
  padding: "0 12px",
  fontSize: 14,
  lineHeight: 1,
  fontWeight: 950,
  cursor: "pointer",
};

const triggerLarge: CSSProperties = {
  height: 40,
  padding: "0 14px",
  fontSize: 15,
};

const overlay: CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 90,
  display: "grid",
  placeItems: "center",
  background: "rgba(15, 23, 42, 0.52)",
  padding: 24,
};

const modal: CSSProperties = {
  width: "min(960px, calc(100vw - 48px))",
  maxHeight: "calc(100vh - 48px)",
  display: "grid",
  gridTemplateRows: "auto auto auto minmax(0, 1fr)",
  gap: 14,
  borderRadius: 8,
  background: "var(--asc-surface)",
  color: "var(--asc-text)",
  boxShadow: "var(--asc-shadow-modal)",
  padding: 20,
  fontSize: 15,
};

const header: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-start",
  gap: 12,
};

const profile: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "44px minmax(0, 1fr)",
  gap: 12,
  alignItems: "center",
};

const title: CSSProperties = { margin: 0, fontSize: 22, fontWeight: 950 };
const desc: CSSProperties = { margin: "5px 0 0", color: "var(--asc-text-muted)", fontSize: 15, fontWeight: 850 };
const closeButton: CSSProperties = { width: 38, height: 38, display: "inline-grid", placeItems: "center", border: 0, background: "transparent", color: "var(--asc-text-muted)", cursor: "pointer" };
const summaryGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10 };
const summaryItem: CSSProperties = { display: "grid", gap: 4, borderRadius: 8, background: "var(--asc-bg-subtle)", padding: "11px 12px", fontSize: 14, color: "var(--asc-text-muted)" };
const filterRow: CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, borderBottom: "1px solid var(--asc-border-subtle)", flexWrap: "wrap" };
const tabs: CSSProperties = { display: "inline-flex", gap: 4, alignItems: "center", justifyContent: "start" };
const tab: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
  height: 36,
  borderTopWidth: 0,
  borderRightWidth: 0,
  borderBottomWidth: 2,
  borderLeftWidth: 0,
  borderTopStyle: "solid",
  borderRightStyle: "solid",
  borderBottomStyle: "solid",
  borderLeftStyle: "solid",
  borderTopColor: "transparent",
  borderRightColor: "transparent",
  borderBottomColor: "transparent",
  borderLeftColor: "transparent",
  background: "transparent",
  color: "var(--asc-text-muted)",
  padding: "0 12px",
  fontSize: 15,
  fontWeight: 900,
  lineHeight: 1,
  cursor: "pointer",
};
const tabActive: CSSProperties = { ...tab, color: "var(--asc-primary-hover)", borderBottomColor: "var(--asc-primary)" };
const tabCount: CSSProperties = { color: "var(--asc-text-subtle)", fontSize: 13, fontWeight: 850 };
const rangeSelect: CSSProperties = { height: 38, border: "1px solid var(--asc-border-subtle)", borderRadius: 6, background: "var(--asc-bg-subtle)", color: "var(--asc-text)", padding: "0 30px 0 12px", fontSize: 14, fontWeight: 900 };
const taskList: CSSProperties = { display: "grid", gap: 10, overflowY: "auto", paddingRight: 4 };
const taskCard: CSSProperties = {
  display: "grid",
  gap: 8,
  borderTopWidth: 1,
  borderRightWidth: 1,
  borderBottomWidth: 1,
  borderLeftWidth: 3,
  borderTopStyle: "solid",
  borderRightStyle: "solid",
  borderBottomStyle: "solid",
  borderLeftStyle: "solid",
  borderTopColor: "var(--asc-border-subtle)",
  borderRightColor: "var(--asc-border-subtle)",
  borderBottomColor: "var(--asc-border-subtle)",
  borderLeftColor: "var(--asc-row-divider)",
  borderRadius: 8,
  background: "var(--asc-surface)",
  padding: "12px 14px",
};
const recurringTaskCard: CSSProperties = { borderLeftColor: "var(--asc-primary)" };
const taskCardDone: CSSProperties = { background: "var(--asc-bg-subtle)", borderLeftColor: "var(--asc-success)" };
const taskHead: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" };
const taskTitleBlock: CSSProperties = { minWidth: 0 };
const taskTitleLine: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0, fontSize: 16 };
const taskMeta: CSSProperties = { margin: "5px 0 0", color: "var(--asc-text-muted)", fontSize: 14, fontWeight: 850 };
const taskDesc: CSSProperties = { margin: "6px 0 0", color: "var(--asc-text-subtle)", fontSize: 14, lineHeight: 1.5 };
const taskActions: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 6 };
const recurringBadge: CSSProperties = { display: "inline-flex", alignItems: "center", height: 22, borderRadius: 6, background: "var(--asc-primary-soft)", color: "var(--asc-primary-hover)", padding: "0 8px", fontSize: 12, fontWeight: 950, whiteSpace: "nowrap" };
const statusBadge: CSSProperties = { borderRadius: 6, background: "var(--asc-bg-subtle)", color: "var(--asc-text-subtle)", padding: "5px 9px", fontSize: 13, fontWeight: 900, whiteSpace: "nowrap" };
const statusBadgeDone: CSSProperties = { ...statusBadge, background: "var(--asc-success-soft)", color: "var(--asc-success)" };
const deleteForm: CSSProperties = { margin: 0 };
const deleteButton: CSSProperties = { width: 28, height: 28, display: "inline-grid", placeItems: "center", border: 0, borderRadius: 6, background: "transparent", color: "var(--asc-text-muted)", cursor: "pointer" };
const checkList: CSSProperties = { display: "grid", gap: 4, borderTop: "1px solid var(--asc-border-subtle)", paddingTop: 8 };
const doneHeading: CSSProperties = { color: "var(--asc-text-muted)", textDecoration: "line-through", textDecorationThickness: 2, textDecorationColor: "var(--asc-text-soft)" };
const emptyText: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 14, fontWeight: 850 };
const emptyBox: CSSProperties = { borderRadius: 8, background: "var(--asc-bg-subtle)", color: "var(--asc-text-muted)", padding: 16, textAlign: "center", fontWeight: 900, fontSize: 15 };
