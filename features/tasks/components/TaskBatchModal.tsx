"use client";

import { createTaskBatchAction } from "@/features/tasks/actions/taskActions";
import { Icon } from "@/components/ui/Icon";
import type { ClassGroup, User } from "@prisma/client";
import type { CSSProperties } from "react";
import { useMemo, useState } from "react";

type StaffOption = Pick<User, "id" | "name" | "role">;
type ClassOption = Pick<ClassGroup, "id" | "name">;
type TriggerVariant = "primary" | "secondary";

type ParsedItem = {
  id: string;
  title: string;
  assigneeIds: string[];
  groupLabel: string;
};

type ParsedGroup = {
  key: string;
  label: string;
  items: ParsedItem[];
};

export default function TaskBatchModal({
  staff,
  classGroups,
  defaultSelectedAssigneeIds = [],
  initialText,
  triggerLabel = "일반 업무 추가",
  triggerVariant = "primary",
}: {
  staff: StaffOption[];
  classGroups: ClassOption[];
  defaultSelectedAssigneeIds?: string[];
  initialText?: string;
  triggerLabel?: string;
  triggerVariant?: TriggerVariant;
}) {
  const [open, setOpen] = useState(false);
  const [assignmentMode, setAssignmentMode] = useState<"class" | "assignee">("assignee");
  const [selectedClassId, setSelectedClassId] = useState(classGroups[0]?.id ?? "");
  const [selectedAssigneeIds, setSelectedAssigneeIds] = useState<string[]>(defaultSelectedAssigneeIds);
  const [staffQuery, setStaffQuery] = useState("");
  const [dueDate, setDueDate] = useState(todayValue());
  const [rawText, setRawText] = useState(initialText?.trim() ? initialText : "");

  const selectedClass = classGroups.find((group) => group.id === selectedClassId);
  const filteredStaff = useMemo(() => {
    const query = staffQuery.trim().replace(/\s+/g, "").toLocaleLowerCase("ko-KR");
    if (!query) return staff;
    return staff.filter((member) => `${member.name}${roleLabel(member.role)}`.replace(/\s+/g, "").toLocaleLowerCase("ko-KR").includes(query));
  }, [staff, staffQuery]);
  const parsed = useMemo(
    () => parseTaskText(rawText, staff, {
      mode: assignmentMode,
      classLabel: selectedClass?.name ?? "선택한 반",
    }),
    [assignmentMode, rawText, selectedClass?.name, staff]
  );
  const payload = useMemo(() => JSON.stringify({
    rawText,
    dueDate,
    taskType: "OTHER",
    classGroupId: assignmentMode === "class" ? selectedClassId : "",
    items: parsed.items.map((item) => ({ title: item.title, assigneeIds: item.assigneeIds })),
  }), [assignmentMode, dueDate, parsed.items, rawText, selectedClassId]);
  const unassignedCount = parsed.items.filter((item) => item.assigneeIds.length === 0 && assignmentMode === "assignee").length;
  const canSubmit = parsed.items.length > 0 && unassignedCount === 0 && (assignmentMode === "assignee" || Boolean(selectedClassId));

  function openModal() {
    setRawText(initialText?.trim() ? initialText : "");
    setSelectedAssigneeIds(defaultSelectedAssigneeIds);
    setStaffQuery("");
    setOpen(true);
  }

  function applyAssigneeSelection(nextIds: string[]) {
    setSelectedAssigneeIds(nextIds);
    setAssignmentMode("assignee");
    appendMissingAssigneeHeaders(nextIds);
  }

  function appendMissingAssigneeHeaders(nextIds: string[]) {
    const existingIds = assigneeIdsMentionedInInput(rawText, staff);
    const additions = staff
      .filter((member) => nextIds.includes(member.id) && !existingIds.has(member.id))
      .map((member) => `${member.name} - `);
    if (additions.length === 0) return;
    setRawText((current) => [current.trimEnd(), additions.join("\n")].filter(Boolean).join("\n"));
  }

  function toggleAssignee(id: string, checked: boolean) {
    const nextIds = checked
      ? Array.from(new Set([...selectedAssigneeIds, id]))
      : selectedAssigneeIds.filter((item) => item !== id);
    applyAssigneeSelection(nextIds);
  }

  function selectFilteredStaff() {
    applyAssigneeSelection(Array.from(new Set([...selectedAssigneeIds, ...filteredStaff.map((member) => member.id)])));
  }

  function clearAssignees() {
    setSelectedAssigneeIds([]);
  }

  function loadInputFromPreview() {
    if (parsed.groups.length === 0) return;
    setRawText(groupsToInput(parsed.groups, assignmentMode));
  }

  return (
    <>
      <button type="button" className={`asc-button asc-button--${triggerVariant} asc-button--sm`} onClick={openModal}>
        <span className="asc-button__label">{triggerLabel}</span>
      </button>
      {open && (
        <div style={overlay}>
          <section style={modal} role="dialog" aria-modal="true" aria-labelledby="task-batch-title">
            <header style={modalHeader}>
              <div>
                <h2 id="task-batch-title" style={modalTitle}>일반 업무 추가</h2>
                <p style={modalDesc}>담당자를 선택하거나 이름과 업무를 입력하면 담당자별 업무로 정리됩니다.</p>
              </div>
              <button type="button" aria-label="닫기" style={closeButton} onClick={() => setOpen(false)}>
                <Icon name="x" size={18} />
              </button>
            </header>

            <form id="task-batch-form" action={createTaskBatchAction} style={modalBody}>
              <input type="hidden" name="payload" value={payload} />

              <div style={modeGrid}>
                <button type="button" style={assignmentMode === "assignee" ? modeButtonActive : modeButton} onClick={() => setAssignmentMode("assignee")}>
                  담당자별 배정
                </button>
                <button type="button" style={assignmentMode === "class" ? modeButtonActive : modeButton} onClick={() => setAssignmentMode("class")}>
                  반/수업 단위 배정
                </button>
              </div>

              <div style={optionGrid}>
                {assignmentMode === "class" && (
                  <label style={fieldBlock}>
                    <span style={fieldLabel}>반/수업</span>
                    <select style={selectInput} value={selectedClassId} onChange={(event) => setSelectedClassId(event.target.value)}>
                      {classGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
                    </select>
                  </label>
                )}
                <label style={fieldBlock}>
                  <span style={fieldLabel}>진행일</span>
                  <input style={selectInput} type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
                </label>
              </div>

              <section style={editorGrid}>
                <div style={leftStack}>
                  {assignmentMode === "assignee" && (
                    <section style={staffPanel}>
                      <div style={panelHead}>
                        <h3 style={panelTitle}>담당자 선택</h3>
                        <span style={countBadge}>{selectedAssigneeIds.length}명 선택</span>
                      </div>
                      <div style={staffTools}>
                        <input
                          style={staffSearch}
                          value={staffQuery}
                          onChange={(event) => setStaffQuery(event.target.value)}
                          placeholder="이름 검색"
                        />
                        <button type="button" style={miniButton} onClick={selectFilteredStaff}>보이는 담당자 선택</button>
                        <button type="button" style={miniButton} onClick={clearAssignees}>해제</button>
                      </div>
                      <div style={staffList}>
                        {filteredStaff.map((member) => (
                          <label key={member.id} style={selectedAssigneeIds.includes(member.id) ? staffOptionActive : staffOption}>
                            <input
                              type="checkbox"
                              checked={selectedAssigneeIds.includes(member.id)}
                              onChange={(event) => toggleAssignee(member.id, event.currentTarget.checked)}
                            />
                            <span>{member.name}</span>
                            <small>{roleLabel(member.role)}</small>
                          </label>
                        ))}
                        {filteredStaff.length === 0 && <p style={emptyText}>검색 결과가 없습니다.</p>}
                      </div>
                    </section>
                  )}

                  <section style={inputPanel}>
                    <div style={panelHead}>
                      <h3 style={panelTitle}>업무 내용 입력</h3>
                    </div>
                    <textarea
                      style={largeTextarea}
                      value={rawText}
                      onChange={(event) => setRawText(event.target.value)}
                      placeholder={
                        assignmentMode === "class"
                          ? "업무 내용을 줄마다 입력하세요.\n\n테스트 채점 확인\n결석 학생 보강 필요 여부 정리"
                          : "담당자를 선택하면 아래처럼 자동으로 들어갑니다.\n\n신동윤 - 테스트 채점 확인\n김건형 - 결석 학생 보강 필요 여부 정리"
                      }
                    />
                  </section>
                </div>

                <section style={previewPanel}>
                  <div style={previewHead}>
                    <h3 style={panelTitle}>생성될 업무</h3>
                    <span style={countBadge}>{parsed.items.length}개 업무</span>
                    {unassignedCount > 0 && <span style={warnBadge}>미분류 {unassignedCount}건</span>}
                    <button type="button" style={loadButton} onClick={loadInputFromPreview} disabled={parsed.groups.length === 0}>입력 내용 정리</button>
                  </div>
                  <div style={previewGroups}>
                    {parsed.groups.map((group) => (
                      <section key={group.key} style={previewGroup}>
                        <div style={previewGroupTitle}>
                          <b>{group.label}</b>
                          <span>{group.items.length}개</span>
                        </div>
                        {group.items.map((item) => (
                          <div key={item.id} style={previewItem}>
                            <span style={boxIcon} />
                            <span>{item.title}</span>
                          </div>
                        ))}
                      </section>
                    ))}
                    {parsed.items.length === 0 && <p style={emptyText}>업무 내용을 입력하면 미리보기가 자동으로 생성됩니다.</p>}
                  </div>
                </section>
              </section>

              <footer style={modalFooter}>
                <p>{assignmentMode === "class" ? "이름 없는 업무는 선택한 반의 담당자에게 일괄 배정됩니다." : "여러 담당자를 선택한 뒤 각 줄의 하이픈 뒤에 업무를 적어주세요."}</p>
                <div style={modalActions}>
                  <button type="button" style={ghostButton} onClick={() => setOpen(false)}>취소</button>
                  <button type="submit" style={primaryButton} disabled={!canSubmit}>업무 배정하기</button>
                </div>
              </footer>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

function parseTaskText(rawText: string, staff: StaffOption[], options: { mode: "class" | "assignee"; classLabel: string }) {
  const items: ParsedItem[] = [];
  let currentAssignees: StaffOption[] = [];
  let index = 0;

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const split = splitHeaderAndTask(line, staff);
    if (split.names.length > 0) {
      currentAssignees = split.names;
      if (split.title) {
        addParsedItems(items, split.names, split.title, options, index++);
      }
      continue;
    }

    const title = normalizeTaskLine(line);
    if (!title) continue;
    addParsedItems(items, currentAssignees, title, options, index++);
  }

  const groups = groupParsedItems(items, options.classLabel);
  return { items, groups };
}

function splitHeaderAndTask(line: string, staff: StaffOption[]) {
  const delimiter = findDelimiter(line);
  const possibleNames = delimiter >= 0 ? line.slice(0, delimiter).trim() : line.trim();
  const names = parseNames(possibleNames, staff);
  if (names.length === 0) return { names: [], title: "" };

  const title = delimiter >= 0 ? normalizeTaskLine(line.slice(delimiter + 1).replace(/^[-:]\s*/, "")) : "";
  return { names, title };
}

function findDelimiter(line: string) {
  return line.search(/\s[-:]\s|[-:]/);
}

function parseNames(value: string, staff: StaffOption[]) {
  const candidates = value
    .split(",")
    .map((name) => name.trim().replace(/^@/, "").replace(/^[([{\s]+|[\])}\s]+$/g, ""))
    .filter(Boolean);
  if (candidates.length === 0) return [];

  const matches: StaffOption[] = [];
  for (const candidate of candidates) {
    const compactCandidate = candidate.replace(/\s+/g, "");
    const match = staff.find((member) => {
      const compactName = member.name.replace(/\s+/g, "");
      return compactCandidate === compactName || candidate.startsWith(member.name);
    });
    if (!match) return [];
    matches.push(match);
  }
  return matches;
}

function assigneeIdsMentionedInInput(rawText: string, staff: StaffOption[]) {
  const ids = new Set<string>();
  for (const line of rawText.split(/\r?\n/)) {
    for (const assignee of splitHeaderAndTask(line.trim(), staff).names) {
      ids.add(assignee.id);
    }
  }
  return ids;
}

function addParsedItems(items: ParsedItem[], assignees: StaffOption[], rawTitle: string, options: { mode: "class" | "assignee"; classLabel: string }, index: number) {
  const title = normalizeTaskLine(rawTitle);
  if (!title) return;

  if (assignees.length === 0) {
    items.push({
      id: `class-${index}`,
      title,
      assigneeIds: [],
      groupLabel: options.mode === "class" ? options.classLabel : "미분류 업무",
    });
    return;
  }

  for (const assignee of assignees) {
    items.push({
      id: `${assignee.id}-${index}`,
      title,
      assigneeIds: [assignee.id],
      groupLabel: `${assignee.name} ${roleLabel(assignee.role)}`,
    });
  }
}

function groupParsedItems(items: ParsedItem[], classLabel: string) {
  const groups = new Map<string, ParsedGroup>();
  for (const item of items) {
    const key = item.assigneeIds[0] ?? "class";
    const label = item.assigneeIds.length > 0 ? item.groupLabel : `${classLabel} 담당자`;
    const group = groups.get(key) ?? { key, label, items: [] };
    group.items.push(item);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function groupsToInput(groups: ParsedGroup[], mode: "class" | "assignee") {
  if (mode === "class") {
    return groups.flatMap((group) => group.items.map((item) => item.title)).join("\n");
  }
  return groups
    .map((group) => `${group.label.replace(/\s+(조교|강사|실장|관리자)$/u, "")}\n${group.items.map((item) => `- ${item.title}`).join("\n")}`)
    .join("\n\n");
}

function normalizeTaskLine(line: string) {
  return line.replace(/^(\-|\*|☐|\[ \]|\d+\.)\s*/, "").trim();
}

function todayValue() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function roleLabel(role: string) {
  if (role === "ADMIN") return "관리자";
  if (role === "MANAGER") return "실장";
  if (role === "TEACHER") return "강사";
  if (role === "ASSISTANT") return "조교";
  return role;
}

const overlay: CSSProperties = { position: "fixed", inset: 0, zIndex: 80, display: "grid", placeItems: "center", background: "rgba(15, 23, 42, 0.54)", padding: 24 };
const modal: CSSProperties = { width: "min(1180px, calc(100vw - 48px))", maxHeight: "calc(100vh - 48px)", overflow: "auto", border: "1px solid var(--asc-surface-border)", borderRadius: 8, background: "var(--asc-surface)", color: "var(--asc-text)", boxShadow: "var(--asc-shadow-modal)" };
const modalHeader: CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, padding: "22px 24px 14px", borderBottom: "1px solid var(--asc-row-divider)" };
const modalTitle: CSSProperties = { margin: 0, fontSize: 24, fontWeight: 950 };
const modalDesc: CSSProperties = { margin: "6px 0 0", color: "var(--asc-text-subtle)", fontSize: 14, lineHeight: 1.5, fontWeight: 800 };
const modalActions: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" };
const closeButton: CSSProperties = { width: 34, height: 34, border: 0, borderRadius: 6, background: "transparent", color: "var(--asc-text-muted)", cursor: "pointer" };
const modalBody: CSSProperties = { display: "grid", gap: 16, padding: 24 };
const modeGrid: CSSProperties = { display: "inline-grid", gridTemplateColumns: "auto auto", gap: 6, justifyContent: "start" };
const modeButton: CSSProperties = { height: 36, border: "1px solid var(--asc-border)", borderRadius: 6, background: "var(--asc-bg-subtle)", color: "var(--asc-text)", padding: "0 13px", fontSize: 15, lineHeight: 1, fontWeight: 900, cursor: "pointer" };
const modeButtonActive: CSSProperties = { ...modeButton, background: "var(--asc-primary)", borderColor: "var(--asc-primary)", color: "#fff" };
const optionGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 };
const fieldBlock: CSSProperties = { display: "grid", gap: 7 };
const fieldLabel: CSSProperties = { fontSize: 14, fontWeight: 950, color: "var(--asc-text-subtle)" };
const selectInput: CSSProperties = { width: "100%", height: 44, border: "1px solid var(--asc-border)", borderRadius: 6, background: "var(--asc-surface)", color: "var(--asc-text)", padding: "0 13px", fontSize: 15, fontWeight: 850 };
const editorGrid: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(0, 1.1fr) minmax(360px, 0.9fr)", gap: 12, alignItems: "start" };
const leftStack: CSSProperties = { display: "grid", gap: 10, minWidth: 0 };
const staffPanel: CSSProperties = { borderRadius: 8, background: "var(--asc-bg-subtle)", padding: 14 };
const panelHead: CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 };
const panelTitle: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 950 };
const staffTools: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(200px, 1fr) auto auto", gap: 8, marginTop: 10 };
const staffSearch: CSSProperties = { height: 40, border: "1px solid var(--asc-border)", borderRadius: 6, background: "var(--asc-surface)", color: "var(--asc-text)", padding: "0 13px", fontSize: 15, fontWeight: 850 };
const miniButton: CSSProperties = { minHeight: 36, border: "1px solid var(--asc-border)", borderRadius: 6, background: "var(--asc-surface)", color: "var(--asc-text)", padding: "0 10px", fontSize: 14, lineHeight: 1, fontWeight: 900, cursor: "pointer" };
const staffList: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(176px, 1fr))", gap: 7, maxHeight: 196, overflowY: "auto", marginTop: 10, paddingRight: 2 };
const staffOption: CSSProperties = { display: "grid", gridTemplateColumns: "18px minmax(0, 1fr) auto", gap: 7, alignItems: "center", minHeight: 40, borderRadius: 6, background: "var(--asc-surface)", padding: "7px 9px", fontSize: 14, fontWeight: 900, cursor: "pointer" };
const staffOptionActive: CSSProperties = { ...staffOption, boxShadow: "inset 0 0 0 1px var(--asc-primary)", background: "var(--asc-primary-soft)" };
const inputPanel: CSSProperties = { borderRadius: 8, background: "var(--asc-bg-subtle)", padding: 14 };
const largeTextarea: CSSProperties = { width: "100%", minHeight: 292, marginTop: 10, border: "1px solid var(--asc-border)", borderRadius: 6, resize: "vertical", background: "var(--asc-surface)", color: "var(--asc-text)", padding: 14, lineHeight: 1.6, fontSize: 15 };
const previewPanel: CSSProperties = { borderRadius: 8, background: "var(--asc-bg-subtle)", padding: 14, minWidth: 0 };
const previewHead: CSSProperties = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" };
const countBadge: CSSProperties = { borderRadius: 6, background: "var(--asc-surface)", color: "var(--asc-text-subtle)", padding: "5px 10px", fontSize: 14, fontWeight: 950 };
const warnBadge: CSSProperties = { ...countBadge, background: "var(--asc-warning-soft)", color: "var(--asc-warning-text)" };
const loadButton: CSSProperties = { height: 34, border: "1px solid var(--asc-border)", borderRadius: 6, background: "var(--asc-surface)", color: "var(--asc-text)", padding: "0 10px", fontSize: 14, lineHeight: 1, fontWeight: 900, cursor: "pointer" };
const previewGroups: CSSProperties = { display: "grid", gap: 8, marginTop: 10 };
const previewGroup: CSSProperties = { borderRadius: 8, background: "var(--asc-surface)", padding: 12 };
const previewGroupTitle: CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6, fontSize: 15 };
const previewItem: CSSProperties = { display: "grid", gridTemplateColumns: "20px 1fr", gap: 8, alignItems: "center", minHeight: 38, fontSize: 15, borderTop: "1px solid var(--asc-row-divider)" };
const boxIcon: CSSProperties = { width: 14, height: 14, borderRadius: 3, boxShadow: "inset 0 0 0 1px var(--asc-border)" };
const emptyText: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 15, fontWeight: 850 };
const modalFooter: CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, paddingTop: 4, color: "var(--asc-text-subtle)", fontSize: 14, lineHeight: 1.5, fontWeight: 850 };
const primaryButton: CSSProperties = { height: 38, border: "1px solid var(--asc-primary)", borderRadius: 6, background: "var(--asc-primary)", color: "#fff", padding: "0 15px", fontSize: 15, lineHeight: 1, fontWeight: 950, cursor: "pointer" };
const ghostButton: CSSProperties = { height: 38, border: "1px solid var(--asc-border)", borderRadius: 6, background: "var(--asc-surface)", color: "var(--asc-text)", padding: "0 13px", fontSize: 15, lineHeight: 1, fontWeight: 900, cursor: "pointer" };
