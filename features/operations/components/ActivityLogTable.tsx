"use client";

import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Pagination } from "@/components/ui";

export type ActivityLogTableRow = {
  id: string;
  createdAtLabel: string;
  actorName: string;
  actionLabel: string;
  summary: string;
};

type Props = {
  rows: ActivityLogTableRow[];
};

const PAGE_SIZE = 15;

export default function ActivityLogTable({ rows }: Props) {
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visibleRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <section style={tablePanel}>
      <div style={tableWrap}>
        <table style={table}>
          <colgroup>
            <col style={timeColumn} />
            <col style={actorColumn} />
            <col style={categoryColumn} />
            <col />
          </colgroup>
          <thead>
            <tr>
              <Th>시간</Th>
              <Th>작업자</Th>
              <Th>구분</Th>
              <Th>내용</Th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((log) => (
              <tr key={log.id}>
                <Td style={mutedCell}>{log.createdAtLabel}</Td>
                <Td style={actorCell}>{log.actorName}</Td>
                <Td style={categoryCell}>
                  <span style={badge}>{log.actionLabel}</span>
                </Td>
                <Td style={summaryCell}>{log.summary}</Td>
              </tr>
            ))}
            {visibleRows.length === 0 && (
              <tr>
                <td style={emptyTd} colSpan={4}>아직 기록된 변경 이력이 없습니다.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pagination page={safePage} pageCount={pageCount} onPageChange={setPage} label="최근 변경 기록 페이지" />
    </section>
  );
}

function Th({ children }: { children: ReactNode }) {
  return <th style={th}>{children}</th>;
}

function Td({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <td style={{ ...td, ...style }}>{children}</td>;
}

const tablePanel: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-lg)", background: "var(--asc-surface)", overflow: "hidden" };
const tableWrap: CSSProperties = { overflow: "auto" };
const table: CSSProperties = { width: "100%", minWidth: 1040, borderCollapse: "collapse", tableLayout: "fixed", fontSize: 13 };
const timeColumn: CSSProperties = { width: "14%" };
const actorColumn: CSSProperties = { width: "14%" };
const categoryColumn: CSSProperties = { width: "18%" };
const th: CSSProperties = { position: "sticky", top: 0, textAlign: "left", background: "var(--asc-bg-subtle)", padding: "8px 9px", borderBottom: "1px solid var(--asc-row-divider)", color: "var(--asc-text-subtle)", fontSize: 12, fontWeight: 950, whiteSpace: "nowrap" };
const td: CSSProperties = { padding: "9px 10px", borderBottom: "1px solid var(--asc-row-divider)", verticalAlign: "top", lineHeight: 1.45 };
const emptyTd: CSSProperties = { ...td, textAlign: "center", color: "var(--asc-text-muted)", padding: 14 };
const badge: CSSProperties = { display: "inline-flex", alignItems: "center", borderRadius: "var(--asc-radius-md)", background: "var(--asc-primary-soft)", color: "var(--asc-primary-hover)", padding: "3px 7px", fontWeight: 900, whiteSpace: "nowrap" };
const mutedCell: CSSProperties = { color: "var(--asc-text-subtle)", whiteSpace: "normal" };
const actorCell: CSSProperties = { fontWeight: 800, color: "var(--asc-text)", wordBreak: "keep-all" };
const categoryCell: CSSProperties = { textAlign: "left" };
const summaryCell: CSSProperties = { color: "var(--asc-text)", overflowWrap: "anywhere", wordBreak: "keep-all" };
