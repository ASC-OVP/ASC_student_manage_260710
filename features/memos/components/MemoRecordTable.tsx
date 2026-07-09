"use client";

import Link from "next/link";
import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Pagination } from "@/components/ui";

type MemoSource =
  | "announcement"
  | "student"
  | "student-base"
  | "class"
  | "lesson"
  | "assistant"
  | "work-shift"
  | "task"
  | "attendance"
  | "assignment"
  | "score"
  | "omr"
  | "calendar-event";

export type MemoRecordTableRow = {
  key: string;
  source: MemoSource;
  sourceLabel: string;
  targetLabel: string;
  targetHref: string;
  content: string;
  typeLabel: string;
  isImportant: boolean;
  writerName: string;
  createdAtLabel: string;
};

type Props = {
  rows: MemoRecordTableRow[];
};

const PAGE_SIZE = 15;

export default function MemoRecordTable({ rows }: Props) {
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visibleRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <section style={tablePanel}>
      <div style={resultBar}>
        <div style={resultLeft}>
          <b>{rows.length}개</b>
          <span>필터 결과</span>
          <span style={muted}>페이지당 {PAGE_SIZE}개</span>
        </div>
      </div>

      <div style={tableWrap}>
        <table style={table}>
          <thead>
            <tr>
              <Th>구분</Th>
              <Th>대상</Th>
              <Th>내용</Th>
              <Th>유형</Th>
              <Th>작성자</Th>
              <Th>작성일</Th>
              <Th>이동</Th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.key}>
                <Td>
                  <span style={sourceBadge(row.source)}>{row.sourceLabel}</span>
                  {row.isImportant && <span style={importantBadge}>중요</span>}
                </Td>
                <Td><b>{row.targetLabel || "-"}</b></Td>
                <Td><p className="memo-clamp" style={memoText}>{row.content}</p></Td>
                <Td>{row.typeLabel}</Td>
                <Td>{row.writerName}</Td>
                <Td>{row.createdAtLabel}</Td>
                <Td><Link href={row.targetHref} style={linkButton}>열기</Link></Td>
              </tr>
            ))}
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={7} style={emptyCell}>조건에 맞는 메모가 없습니다.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pagination page={safePage} pageCount={pageCount} onPageChange={setPage} label="메모 기록 페이지" />
    </section>
  );
}

function Th({ children }: { children: ReactNode }) {
  return <th style={th}>{children}</th>;
}

function Td({ children }: { children: ReactNode }) {
  return <td style={td}>{children}</td>;
}

function sourceBadge(source: MemoSource): CSSProperties {
  const colors: Record<MemoSource, { bg: string; fg: string }> = {
    announcement: { bg: "var(--asc-accent-soft)", fg: "var(--asc-accent)" },
    student: { bg: "var(--asc-primary-soft)", fg: "var(--asc-primary)" },
    "student-base": { bg: "var(--asc-primary-softer)", fg: "var(--asc-primary-deep)" },
    class: { bg: "var(--asc-success-soft)", fg: "var(--asc-success)" },
    lesson: { bg: "var(--asc-success-soft)", fg: "var(--asc-success)" },
    assistant: { bg: "var(--asc-warning-soft)", fg: "var(--asc-warning-text)" },
    "work-shift": { bg: "var(--asc-warning-soft)", fg: "var(--asc-warning-text)" },
    task: { bg: "var(--asc-warning-soft)", fg: "var(--asc-warning-text)" },
    attendance: { bg: "var(--asc-info-soft)", fg: "var(--asc-info)" },
    assignment: { bg: "var(--asc-info-soft)", fg: "var(--asc-info)" },
    score: { bg: "var(--asc-danger-soft)", fg: "var(--asc-danger)" },
    omr: { bg: "var(--asc-bg-subtle)", fg: "var(--asc-text-subtle)" },
    "calendar-event": { bg: "var(--asc-danger-soft)", fg: "var(--asc-danger)" },
  };
  const color = colors[source];
  return { ...badge, background: color.bg, color: color.fg };
}

const tablePanel: CSSProperties = { background: "var(--asc-surface)", border: "1px solid var(--asc-border-subtle)", borderRadius: "var(--asc-radius-md)", overflow: "hidden" };
const resultBar: CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "8px 10px", borderBottom: "1px solid var(--asc-border-subtle)", flexWrap: "wrap" };
const resultLeft: CSSProperties = { display: "flex", alignItems: "center", gap: 8, color: "var(--asc-text-subtle)", fontSize: 13, flexWrap: "wrap" };
const tableWrap: CSSProperties = { overflow: "auto" };
const table: CSSProperties = { width: "100%", minWidth: 900, borderCollapse: "collapse", fontSize: 12 };
const th: CSSProperties = { textAlign: "left", padding: "8px 9px", background: "var(--asc-bg-subtle)", borderBottom: "1px solid var(--asc-border-subtle)", color: "var(--asc-text-subtle)", whiteSpace: "nowrap", fontWeight: 950 };
const td: CSSProperties = { padding: "7px 9px", borderBottom: "1px solid var(--asc-border-subtle)", verticalAlign: "top" };
const memoText: CSSProperties = { margin: 0, maxWidth: 560, whiteSpace: "normal", lineHeight: 1.35, color: "var(--asc-text-subtle)", overflow: "hidden" };
const badge: CSSProperties = { display: "inline-flex", alignItems: "center", borderRadius: "var(--asc-radius-md)", padding: "3px 7px", fontSize: 11, fontWeight: 950, whiteSpace: "nowrap", marginRight: 4 };
const importantBadge: CSSProperties = { ...badge, background: "var(--asc-warning-soft)", color: "var(--asc-warning-text)" };
const linkButton: CSSProperties = { display: "inline-flex", alignItems: "center", height: 26, border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", color: "var(--asc-text)", textDecoration: "none", padding: "0 8px", fontSize: 12, fontWeight: 950, whiteSpace: "nowrap" };
const muted: CSSProperties = { color: "var(--asc-text-muted)" };
const emptyCell: CSSProperties = { padding: 18, textAlign: "center", color: "var(--asc-text-muted)", fontWeight: 900 };
