"use client";

import type { CSSProperties } from "react";

export type PaginationProps = {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  label?: string;
};

export function Pagination({ page, pageCount, onPageChange, label = "페이지" }: PaginationProps) {
  if (pageCount <= 1) return null;

  const pages = visiblePages(page, pageCount);
  const canPrev = page > 1;
  const canNext = page < pageCount;

  return (
    <nav style={pagination} aria-label={label}>
      <button type="button" onClick={() => onPageChange(1)} disabled={!canPrev} style={navButton} aria-label="첫 페이지">
        |‹
      </button>
      <button type="button" onClick={() => onPageChange(page - 1)} disabled={!canPrev} style={navButton} aria-label="이전 페이지">
        ‹
      </button>
      {pages.map((item) => (
        <button
          key={item}
          type="button"
          onClick={() => onPageChange(item)}
          aria-current={item === page ? "page" : undefined}
          style={item === page ? activePageButton : pageButton}
        >
          {item}
        </button>
      ))}
      <button type="button" onClick={() => onPageChange(page + 1)} disabled={!canNext} style={navButton} aria-label="다음 페이지">
        ›
      </button>
      <button type="button" onClick={() => onPageChange(pageCount)} disabled={!canNext} style={navButton} aria-label="마지막 페이지">
        ›|
      </button>
    </nav>
  );
}

function visiblePages(page: number, pageCount: number) {
  const windowSize = 5;
  const halfWindow = Math.floor(windowSize / 2);
  const start = Math.max(1, Math.min(page - halfWindow, pageCount - windowSize + 1));
  const end = Math.min(start + windowSize - 1, pageCount);
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

const pagination: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  padding: "9px 10px",
  color: "var(--asc-text)",
  fontSize: 13,
  fontWeight: 900,
};

const pageButton: CSSProperties = {
  border: 0,
  background: "transparent",
  color: "var(--asc-text)",
  padding: "2px 1px",
  minWidth: 16,
  cursor: "pointer",
  font: "inherit",
};

const activePageButton: CSSProperties = {
  ...pageButton,
  color: "var(--asc-danger)",
  textDecoration: "underline",
  textUnderlineOffset: 2,
};

const navButton: CSSProperties = {
  border: 0,
  background: "transparent",
  color: "var(--asc-text-muted)",
  padding: "2px 1px",
  minWidth: 16,
  cursor: "pointer",
  font: "inherit",
};
