import Link from "next/link";
import type { CSSProperties } from "react";

type Props = {
  page: number;
  pageCount: number;
  hrefForPage: (page: number) => string;
  label?: string;
};

export function ServerPagination({ page, pageCount, hrefForPage, label = "페이지" }: Props) {
  if (pageCount <= 1) return null;

  const pages = visiblePages(page, pageCount);
  const canPrev = page > 1;
  const canNext = page < pageCount;

  return (
    <nav style={pagination} aria-label={label}>
      {canPrev ? <Link href={hrefForPage(1)} style={navLink} aria-label="첫 페이지">{"<<"}</Link> : <span style={disabledLink}>{"<<"}</span>}
      {canPrev ? <Link href={hrefForPage(page - 1)} style={navLink} aria-label="이전 페이지">{"<"}</Link> : <span style={disabledLink}>{"<"}</span>}
      {pages.map((item) => (
        item === page ? (
          <span key={item} aria-current="page" style={activePageLink}>{item}</span>
        ) : (
          <Link key={item} href={hrefForPage(item)} style={pageLink}>{item}</Link>
        )
      ))}
      {canNext ? <Link href={hrefForPage(page + 1)} style={navLink} aria-label="다음 페이지">{">"}</Link> : <span style={disabledLink}>{">"}</span>}
      {canNext ? <Link href={hrefForPage(pageCount)} style={navLink} aria-label="마지막 페이지">{">>"}</Link> : <span style={disabledLink}>{">>"}</span>}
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

const pageLink: CSSProperties = {
  color: "var(--asc-text)",
  minWidth: 16,
  textAlign: "center",
  textDecoration: "none",
};

const activePageLink: CSSProperties = {
  ...pageLink,
  color: "var(--asc-danger)",
  textDecoration: "underline",
  textUnderlineOffset: 2,
};

const navLink: CSSProperties = {
  ...pageLink,
  color: "var(--asc-text-muted)",
};

const disabledLink: CSSProperties = {
  ...navLink,
  opacity: .35,
};
