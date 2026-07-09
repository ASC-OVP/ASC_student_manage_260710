import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

export default function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main style={page}>
      <div style={shell}>
        <aside style={introPanel}>
          <Link href="/" style={brand}>
            <span style={brandMark}>ASC</span>
            <span style={brandText}>학원 운영 보드</span>
          </Link>
          <div style={introBody}>
            <p style={introTitle}>출결, 과제, OMR, 문자 발송을 한 곳에서 관리합니다.</p>
            <div style={introList}>
              <span style={introItem}>학원 코드 기반 계정 관리</span>
              <span style={introItem}>관리자와 조교 권한 분리</span>
              <span style={introItem}>운영 데이터 보호를 위한 로그인</span>
            </div>
          </div>
        </aside>

        <section style={card}>
          <div style={head}>
            <h1 style={titleStyle}>{title}</h1>
            <p style={desc}>{description}</p>
          </div>
          {children}
          {footer && <div style={footerStyle}>{footer}</div>}
        </section>
      </div>
    </main>
  );
}

export const authForm: CSSProperties = { display: "grid", gap: 12 };
export const authLinks: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  gap: 12,
  flexWrap: "wrap",
  fontSize: 13,
  fontWeight: 850,
};
export const authLink: CSSProperties = { color: "var(--asc-primary-hover)", textDecoration: "none" };
export const authSelect: CSSProperties = {
  height: 42,
  border: "1px solid var(--asc-border)",
  borderRadius: "var(--asc-radius-md)",
  background: "var(--asc-surface)",
  color: "var(--asc-text)",
  padding: "0 12px",
  fontWeight: 850,
};

const page: CSSProperties = {
  minHeight: "100vh",
  display: "grid",
  placeItems: "center",
  backgroundColor: "#0b1220",
  backgroundImage: [
    "linear-gradient(125deg, rgba(37, 99, 235, 0.18) 0%, rgba(37, 99, 235, 0) 38%)",
    "linear-gradient(235deg, rgba(15, 118, 110, 0.12) 0%, rgba(15, 118, 110, 0) 36%)",
    "linear-gradient(160deg, #111827 0%, #172033 47%, #0b1220 100%)",
  ].join(", "),
  backgroundSize: "cover",
  backgroundPosition: "center",
  color: "var(--asc-text)",
  padding: 32,
};

const shell: CSSProperties = {
  width: "min(1040px, 100%)",
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))",
  border: 0,
  borderRadius: "var(--asc-radius-lg)",
  background: "var(--asc-surface)",
  boxShadow: "0 2px 8px rgba(0, 0, 0, 0.22)",
  overflow: "hidden",
};

const introPanel: CSSProperties = {
  display: "grid",
  gridTemplateRows: "auto minmax(0, 1fr)",
  alignContent: "stretch",
  gap: 40,
  minHeight: 560,
  padding: 32,
  borderRight: "1px solid rgba(148, 163, 184, 0.16)",
  backgroundColor: "#0f172a",
  backgroundImage: "none",
  color: "var(--asc-sidebar-text)",
};

const brand: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 11,
  color: "inherit",
  textDecoration: "none",
};

const brandMark: CSSProperties = {
  display: "grid",
  placeItems: "center",
  width: 48,
  height: 36,
  borderRadius: "var(--asc-radius-md)",
  background: "rgba(96, 165, 250, 0.14)",
  boxShadow: "inset 0 0 0 1px rgba(147, 197, 253, 0.16)",
  color: "#fff",
  fontSize: 16,
  fontWeight: 950,
};

const brandText: CSSProperties = { fontSize: 15, fontWeight: 900 };

const introBody: CSSProperties = { alignSelf: "end", display: "grid", gap: 20, paddingBottom: 14 };
const introTitle: CSSProperties = { margin: 0, maxWidth: 420, color: "#f8fafc", fontSize: 25, lineHeight: 1.34, fontWeight: 950 };
const introList: CSSProperties = { display: "grid", gap: 8, maxWidth: 452 };
const introItem: CSSProperties = {
  minHeight: 40,
  display: "flex",
  alignItems: "center",
  borderRadius: "var(--asc-radius-md)",
  background: "rgba(15, 23, 42, 0.76)",
  boxShadow: "inset 0 0 0 1px rgba(148, 163, 184, 0.1), inset 3px 0 0 rgba(96, 165, 250, 0.48)",
  color: "#e5e7eb",
  padding: "0 12px 0 14px",
  fontSize: 13,
  lineHeight: 1.35,
  fontWeight: 850,
};

const card: CSSProperties = {
  display: "grid",
  alignContent: "center",
  gap: 20,
  padding: 42,
  background: "var(--asc-bg-subtle)",
};

const head: CSSProperties = { display: "grid", gap: 8 };
const titleStyle: CSSProperties = { margin: 0, fontSize: 30, letterSpacing: 0, fontWeight: 950 };
const desc: CSSProperties = { margin: 0, color: "var(--asc-text-muted)", fontSize: 14, lineHeight: 1.6 };
const footerStyle: CSSProperties = { borderTop: "1px solid var(--asc-border-subtle)", paddingTop: 16 };
