"use client";

import { useMemo, useState, type CSSProperties } from "react";

export type OmrQuestionTypeOption = {
  id: string;
  parentId: string | null;
  level: number;
  name: string;
};

type Props = {
  name: string;
  questionNo: number;
  answer: string;
  score: number;
  types: OmrQuestionTypeOption[];
  defaultTypeId?: string | null;
  disabled?: boolean;
};

export default function OmrQuestionTypePicker({ name, questionNo, answer, score, types, defaultTypeId, disabled = false }: Props) {
  const roots = useMemo(() => types.filter((type) => type.level === 1), [types]);
  const typeById = useMemo(() => new Map(types.map((type) => [type.id, type])), [types]);
  const defaultDetail = defaultTypeId ? typeById.get(defaultTypeId) ?? null : null;
  const defaultMiddle = defaultDetail?.parentId ? typeById.get(defaultDetail.parentId) ?? null : null;
  const defaultRoot = defaultMiddle?.parentId ? typeById.get(defaultMiddle.parentId) ?? null : null;
  const [selectedRootId, setSelectedRootId] = useState(defaultRoot?.id ?? roots[0]?.id ?? "");
  const [selectedMiddleId, setSelectedMiddleId] = useState(defaultMiddle?.id ?? "");
  const [selectedTypeId, setSelectedTypeId] = useState(defaultDetail?.id ?? "");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const middles = types.filter((type) => type.level === 2 && type.parentId === selectedRootId);
  const activeMiddleId = selectedMiddleId && middles.some((type) => type.id === selectedMiddleId) ? selectedMiddleId : middles[0]?.id ?? "";
  const details = types.filter((type) => type.level === 3 && type.parentId === activeMiddleId);
  const normalizedQuery = query.trim().toLocaleLowerCase("ko-KR");
  const filteredDetails = normalizedQuery
    ? details.filter((type) => type.name.toLocaleLowerCase("ko-KR").includes(normalizedQuery))
    : details;
  const selectedType = selectedTypeId ? typeById.get(selectedTypeId) ?? null : null;
  const selectedLabel = selectedType ? typePathLabel(selectedType, typeById) : "유형 미지정";

  return (
    <div style={wrap}>
      <input type="hidden" name={name} value={selectedTypeId} />
      <div style={topRow}>
        <div style={questionMeta}>
          <b>{questionNo}번</b>
          <span>정답 {answer || "-"} / {score}점</span>
        </div>
        <button type="button" style={toggleButton} onClick={() => setOpen((value) => !value)} disabled={disabled}>
          {selectedType ? "변경" : "+"}
        </button>
      </div>
      <div style={selectedText}>{selectedLabel}</div>
      {open ? (
        <div style={pickerPanel}>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="세부 유형 검색" style={searchInput} />
          <div style={columns}>
            <TypeColumn
              title="대분류"
              items={roots}
              activeId={selectedRootId}
              onSelect={(id) => {
                setSelectedRootId(id);
                setSelectedMiddleId("");
                setSelectedTypeId("");
              }}
            />
            <TypeColumn
              title="중분류"
              items={middles}
              activeId={activeMiddleId}
              onSelect={(id) => {
                setSelectedMiddleId(id);
                setSelectedTypeId("");
              }}
            />
            <TypeColumn
              title="세부 분류"
              items={filteredDetails}
              activeId={selectedTypeId}
              onSelect={(id) => {
                setSelectedMiddleId(activeMiddleId);
                setSelectedTypeId(id);
                setOpen(false);
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function TypeColumn({ title, items, activeId, onSelect }: { title: string; items: OmrQuestionTypeOption[]; activeId: string; onSelect: (id: string) => void }) {
  return (
    <div style={column}>
      <div style={columnTitle}>{title}</div>
      <div style={columnList}>
        {items.map((item) => (
          <button key={item.id} type="button" style={{ ...typeButton, ...(activeId === item.id ? typeButtonActive : {}) }} onClick={() => onSelect(item.id)}>
            {item.name}
          </button>
        ))}
        {items.length === 0 ? <span style={emptyText}>등록된 유형 없음</span> : null}
      </div>
    </div>
  );
}

function typePathLabel(type: OmrQuestionTypeOption, typeById: Map<string, OmrQuestionTypeOption>) {
  const middle = type.parentId ? typeById.get(type.parentId) ?? null : null;
  const root = middle?.parentId ? typeById.get(middle.parentId) ?? null : null;
  return [root?.name, middle?.name, type.name].filter(Boolean).join(" / ");
}

const wrap: CSSProperties = { borderRadius: "var(--asc-radius-md)", background: "var(--asc-surface)", padding: 8, display: "grid", gap: 6, minWidth: 0, boxShadow: "var(--asc-shadow-sm)" };
const topRow: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" };
const questionMeta: CSSProperties = { display: "flex", gap: 7, alignItems: "center", minWidth: 0, fontSize: 12 };
const toggleButton: CSSProperties = { width: 28, height: 28, border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-primary-soft)", color: "var(--asc-primary-deep)", fontWeight: 950, cursor: "pointer" };
const selectedText: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const pickerPanel: CSSProperties = { display: "grid", gap: 8, borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", padding: 8 };
const searchInput: CSSProperties = { width: "100%", minWidth: 0, boxSizing: "border-box", border: "1px solid var(--asc-border-subtle)", borderRadius: "var(--asc-radius-md)", background: "var(--asc-surface)", color: "var(--asc-text)", padding: "7px 8px", fontSize: 12 };
const columns: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 };
const column: CSSProperties = { minWidth: 0, borderRadius: "var(--asc-radius-md)", background: "var(--asc-surface)", overflow: "hidden" };
const columnTitle: CSSProperties = { padding: "7px 8px", background: "var(--asc-bg-subtle)", color: "var(--asc-text-subtle)", fontSize: 12, fontWeight: 900 };
const columnList: CSSProperties = { display: "grid", gap: 2, padding: 5, maxHeight: 168, overflow: "auto" };
const typeButton: CSSProperties = { border: "1px solid transparent", borderRadius: 6, background: "transparent", color: "var(--asc-text)", padding: "6px 7px", textAlign: "left", fontSize: 12, fontWeight: 800, cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const typeButtonActive: CSSProperties = { background: "var(--asc-primary-soft)", color: "var(--asc-primary-deep)" };
const emptyText: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 12, padding: 8 };
