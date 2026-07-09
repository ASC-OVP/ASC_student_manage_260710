import Link from "next/link";
import type { CSSProperties } from "react";
import { getCurrentUser } from "@/lib/auth";

const featureCards = [
  ["학생 현황판", "상담, 출결, 과제, 성적 흐름을 한 화면에서 확인합니다."],
  ["출결 관리", "수업별 출석과 미체크 대상을 빠르게 정리합니다."],
  ["과제 관리", "제출, 미제출, 마감 대상을 담당자별로 나누어 봅니다."],
  ["OMR / 시험 관리", "답안 업로드부터 채점, 성적 반영까지 이어집니다."],
  ["성적 문자 발송", "시험 결과와 안내 문자를 학생과 학부모에게 발송합니다."],
  ["보강 관리", "누락 수업과 보강 필요 학생을 운영 흐름 안에서 추적합니다."],
  ["학부모 리포트", "반복 설명을 줄이고 필요한 정보를 정리해 전달합니다."],
];

export default async function LandingPage() {
  const user = await getCurrentUser();
  const startHref = user ? "/dashboard" : "/auth/login";
  const startLabel = user ? "대시보드로 이동" : "바로 시작하기";

  return (
    <main style={page}>
      <header style={header}>
        <Link href="/" style={brand}>ASC 학원 운영 보드</Link>
        <nav style={nav} aria-label="인증">
          {user ? (
            <>
              <span style={signedInText}>{user.name}님</span>
              <Link href="/dashboard" style={primaryNav}>대시보드로 이동</Link>
            </>
          ) : (
            <>
              <Link href="/auth/login" style={navLink}>로그인</Link>
              <Link href="/auth/signup" style={navLink}>회원가입</Link>
              <Link href={startHref} style={primaryNav}>바로 시작하기</Link>
            </>
          )}
        </nav>
      </header>

      <section style={hero}>
        <div style={heroCopy}>
          <h1 style={heroTitle}>학원 운영의 모든 흐름을<br />ASC 하나로 관리하세요</h1>
          <p style={heroDesc}>
            출결, 과제, 테스트, OMR, 성적 발송, 보강 관리까지
            강사와 조교의 시간을 아껴주는 학원 운영 보드입니다.
          </p>
          <div style={actions}>
            <Link href={startHref} style={primaryButton}>{startLabel}</Link>
            {user ? (
              <Link href="/students" style={secondaryButton}>학생 현황판 열기</Link>
            ) : (
              <Link href="/auth/login" style={secondaryButton}>로그인하기</Link>
            )}
            <a href="mailto:contact@example.com" style={ghostButton}>문의하기</a>
          </div>
        </div>

        <div style={productPanel} aria-label="ASC 운영 보드 미리보기">
          <div style={panelTop}>
            <span style={dot} />
            <span style={panelTitle}>오늘 운영 큐</span>
            <span style={panelMeta}>실시간 정리</span>
          </div>
          <div style={boardGrid}>
            <PreviewMetric label="출석 체크" value="30명" />
            <PreviewMetric label="과제 제출" value="24명" />
            <PreviewMetric label="OMR 검토" value="3건" />
          </div>
          <div style={taskList}>
            <PreviewRow label="미천반 출석 미체크" status="확인 필요" />
            <PreviewRow label="고1 과학 OMR 채점" status="진행 중" />
            <PreviewRow label="학부모 성적 안내 발송" status="대기" />
          </div>
        </div>
      </section>

      <section style={featuresSection} aria-labelledby="features-title">
        <div style={sectionHead}>
          <h2 id="features-title" style={sectionTitle}>운영에 필요한 기능을 한 곳에</h2>
          <p style={sectionDesc}>데스크, 강사, 조교가 같은 기준으로 오늘 해야 할 일을 확인합니다.</p>
        </div>
        <div style={featuresGrid}>
          {featureCards.map(([title, desc]) => (
            <article key={title} style={featureCard}>
              <h3 style={featureTitle}>{title}</h3>
              <p style={featureDesc}>{desc}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function PreviewMetric({ label, value }: { label: string; value: string }) {
  return (
    <div style={metric}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function PreviewRow({ label, status }: { label: string; status: string }) {
  return (
    <div style={previewRow}>
      <span>{label}</span>
      <b>{status}</b>
    </div>
  );
}

const page: CSSProperties = { minHeight: "100vh", background: "#08111f", color: "#f8fafc" };
const header: CSSProperties = { width: "min(1180px, calc(100vw - 32px))", margin: "0 auto", height: 72, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 };
const brand: CSSProperties = { color: "#fff", textDecoration: "none", fontSize: 18, fontWeight: 950 };
const nav: CSSProperties = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" };
const navLink: CSSProperties = { color: "#cbd5e1", textDecoration: "none", padding: "9px 10px", fontSize: 14, fontWeight: 850 };
const signedInText: CSSProperties = { color: "#cbd5e1", padding: "9px 8px", fontSize: 14, fontWeight: 850 };
const primaryNav: CSSProperties = { ...navLink, color: "#fff", background: "#2563eb", borderRadius: 8 };
const hero: CSSProperties = { width: "min(1180px, calc(100vw - 32px))", margin: "0 auto", minHeight: "calc(100vh - 72px)", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 100%), 1fr))", gap: 48, alignItems: "center", padding: "48px 0 72px" };
const heroCopy: CSSProperties = { display: "grid", gap: 22 };
const heroTitle: CSSProperties = { margin: 0, fontSize: "clamp(38px, 7vw, 72px)", lineHeight: 1.08, letterSpacing: 0, fontWeight: 950 };
const heroDesc: CSSProperties = { margin: 0, maxWidth: 620, color: "#cbd5e1", fontSize: 18, lineHeight: 1.7, fontWeight: 650 };
const actions: CSSProperties = { display: "flex", gap: 10, flexWrap: "wrap" };
const primaryButton: CSSProperties = { display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 44, padding: "0 16px", borderRadius: 8, background: "#2563eb", color: "#fff", textDecoration: "none", fontWeight: 950 };
const secondaryButton: CSSProperties = { ...primaryButton, background: "#f8fafc", color: "#0f172a" };
const ghostButton: CSSProperties = { ...primaryButton, background: "transparent", color: "#dbeafe", boxShadow: "inset 0 0 0 1px rgba(148, 163, 184, .42)" };
const productPanel: CSSProperties = { border: "1px solid rgba(148, 163, 184, .25)", borderRadius: 10, background: "#0f172a", boxShadow: "0 20px 60px rgba(0, 0, 0, .28)", overflow: "hidden" };
const panelTop: CSSProperties = { display: "grid", gridTemplateColumns: "12px 1fr auto", gap: 10, alignItems: "center", padding: 14, borderBottom: "1px solid rgba(148, 163, 184, .22)", color: "#cbd5e1", fontSize: 13, fontWeight: 850 };
const dot: CSSProperties = { width: 9, height: 9, borderRadius: 9, background: "#22c55e" };
const panelTitle: CSSProperties = { color: "#fff" };
const panelMeta: CSSProperties = { color: "#93c5fd" };
const boardGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8, padding: 14 };
const metric: CSSProperties = { display: "grid", gap: 6, borderRadius: 8, background: "#111c31", padding: 12, color: "#94a3b8", fontSize: 12, fontWeight: 850 };
const taskList: CSSProperties = { display: "grid", gap: 0, padding: "0 14px 14px" };
const previewRow: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 12, padding: "12px 0", borderTop: "1px solid rgba(148, 163, 184, .16)", color: "#e2e8f0", fontSize: 14 };
const featuresSection: CSSProperties = { width: "min(1180px, calc(100vw - 32px))", margin: "0 auto", padding: "16px 0 84px", display: "grid", gap: 24 };
const sectionHead: CSSProperties = { display: "grid", gap: 8 };
const sectionTitle: CSSProperties = { margin: 0, fontSize: 30, letterSpacing: 0, fontWeight: 950 };
const sectionDesc: CSSProperties = { margin: 0, color: "#cbd5e1", lineHeight: 1.6 };
const featuresGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 };
const featureCard: CSSProperties = { border: "1px solid rgba(148, 163, 184, .2)", borderRadius: 8, background: "#0f172a", padding: 16 };
const featureTitle: CSSProperties = { margin: "0 0 8px", fontSize: 17, fontWeight: 950 };
const featureDesc: CSSProperties = { margin: 0, color: "#cbd5e1", lineHeight: 1.55, fontSize: 14 };
