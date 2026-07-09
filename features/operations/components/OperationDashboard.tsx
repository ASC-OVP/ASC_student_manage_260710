import Link from "next/link";
import type { CSSProperties } from "react";
import { Badge, PageHeader } from "@/components/ui";
import ActivityLogTable, { type ActivityLogTableRow } from "@/features/operations/components/ActivityLogTable";
import { requireUser, roleText } from "@/lib/auth";
import { getActivityCountSince, getRecentActivity, type ActivityLogRow } from "@/lib/activityLog";
import { effectiveClassStatus } from "@/lib/classGroups";
import { todayKoreaDate } from "@/lib/date";
import { prisma } from "@/lib/prisma";
import { canExportFullAcademy } from "@/lib/scopes";
import { surfaceBorder } from "@/lib/styles";

export const dynamic = "force-dynamic";

export default async function OperationsPage() {
  const user = await requireUser();
  const today = todayKoreaDate();
  const sinceToday = `${today} 00:00:00`;

  const [
    studentCount,
    classGroups,
    openTaskCount,
    overdueTaskCount,
    omrReviewCount,
    logsToday,
    recentLogs,
  ] = await Promise.all([
    prisma.student.count({ where: { academyId: user.academyId } }),
    prisma.classGroup.findMany({
      where: { academyId: user.academyId },
      select: { id: true, name: true, status: true, startDate: true, endDate: true, daysOfWeek: true },
      orderBy: { name: "asc" },
    }),
    prisma.task.count({ where: { academyId: user.academyId, status: { not: "DONE" } } }),
    prisma.task.count({
      where: {
        academyId: user.academyId,
        status: { in: ["TODO", "IN_PROGRESS", "HOLD"] },
        dueDate: { lt: new Date() },
      },
    }),
    prisma.omrUpload.count({
      where: {
        academyId: user.academyId,
        OR: [
          { recognizeStatus: { in: ["REVIEW_NEEDED", "FAILED"] } },
          { gradingStatus: { in: ["WAITING", "GRADED_REVIEW_NEEDED"] } },
        ],
      },
    }),
    getActivityCountSince(user.academyId, sinceToday),
    getRecentActivity(user.academyId, 150),
  ]);

  const activeClassCount = classGroups.filter((classGroup) => effectiveClassStatus(classGroup, today) === "ACTIVE").length;
  const canBackup = canExportFullAcademy(user.role);
  const roleGuide = guideForRole(user.role);
  const activityRows: ActivityLogTableRow[] = recentLogs.map((log) => ({
    id: log.id,
    createdAtLabel: formatDateTime(log.createdAt),
    actorName: log.actorName ?? "-",
    actionLabel: actionLabel(log.action),
    summary: formatActivitySummary(log),
  }));

  return (
    <main style={page}>
      <section style={container}>
        <div style={hero}>
          <PageHeader
            eyebrow="운영 점검"
            title="운영 안정화"
            description="운영중인 반, 미완료 업무, 검수 필요한 OMR, 내보내기, 최근 변경 기록을 한 화면에서 확인합니다."
            actions={<div className="asc-status-row"><Badge tone="navy">{user.name}</Badge><Badge>{roleText(user.role)}</Badge></div>}
          />
        </div>

        <div style={statsGrid}>
          <Stat label="학생" value={`${studentCount}명`} note="CSV 내보내기 가능" />
          <Stat label="운영중인 반" value={`${activeClassCount}개`} note={`전체 ${classGroups.length}개`} />
          <Stat label="미완료 업무" value={`${openTaskCount}개`} note={`지연 ${overdueTaskCount}개`} tone={overdueTaskCount > 0 ? "danger" : "default"} />
          <Stat label="OMR 검수" value={`${omrReviewCount}개`} note="인식/채점 확인 필요" tone={omrReviewCount > 0 ? "warn" : "default"} />
          <Stat label="오늘 변경" value={`${logsToday}건`} note="저장/수정/채점 기록" />
        </div>

        <div style={grid}>
          <section style={panel}>
            <div style={panelHead}>
              <div>
                <h2 style={panelTitle}>데이터 내보내기</h2>
                <p style={panelDesc}>권한에 따라 학생 목록 CSV 또는 전체 운영 백업을 받을 수 있습니다.</p>
              </div>
            </div>
            <div style={buttonRow}>
              <a href="/api/export/students" style={primaryButton}>
                학생 CSV 다운로드
              </a>
              {canBackup ? (
                <a href="/api/export/backup" style={secondaryButton}>
                  전체 백업 JSON 다운로드
                </a>
              ) : (
                <span style={disabledButton}>전체 백업은 실장/관리자만 가능</span>
              )}
            </div>
            <p style={hint}>
              백업에는 비밀번호 해시를 제외한 운영 기록만 포함됩니다.
            </p>
          </section>

          <section style={panel}>
            <div style={panelHead}>
              <div>
                <h2 style={panelTitle}>바로가기</h2>
                <p style={panelDesc}>{roleGuide}</p>
              </div>
            </div>
            <div style={shortcutGrid}>
              <Link href="/students" style={shortcut}>학생 현황판</Link>
              <Link href="/classes" style={shortcut}>반 관리</Link>
              <Link href="/tasks" style={shortcut}>업무 관리</Link>
              <Link href="/calendar" style={shortcut}>캘린더</Link>
              <Link href="/omr" style={shortcut}>OMR 검사</Link>
              <Link href="/users" style={shortcut}>계정 관리</Link>
            </div>
          </section>
        </div>

        <section style={panel}>
          <div style={panelHead}>
            <div>
              <h2 style={panelTitle}>최근 변경 기록</h2>
              <p style={panelDesc}>수정, 삭제, 업무 처리, OMR 인식과 채점 같은 주요 작업 기록입니다.</p>
            </div>
          </div>

          <ActivityLogTable rows={activityRows} />
        </section>
      </section>
    </main>
  );
}

function Stat({ label, value, note, tone = "default" }: { label: string; value: string; note: string; tone?: "default" | "warn" | "danger" }) {
  return (
    <div style={{ ...statCard, ...(tone === "warn" ? warnCard : {}), ...(tone === "danger" ? dangerCard : {}) }}>
      <span>{label}</span>
      <b>{value}</b>
      <small>{note}</small>
    </div>
  );
}

function guideForRole(role: string) {
  if (role === "ASSISTANT") return "조교는 일상 업무에 필요한 학생, 반, 업무, OMR 화면을 빠르게 확인합니다.";
  if (role === "TEACHER") return "강사는 담당 반, 학생, 배정 업무, 캘린더, OMR 결과로 바로 이동할 수 있습니다.";
  return "실장과 관리자는 내보내기, 계정, 반, 업무, 시스템 변경 기록을 함께 점검합니다.";
}

function actionLabel(action: string) {
  const labels: Record<string, string> = {
    CREATE: "생성",
    UPDATE: "수정",
    DELETE: "삭제",
    BULK_UPDATE: "일괄 수정",
    EXPORT: "내보내기",
    BACKUP: "백업",
    GRADE: "채점",
    RECOGNIZE: "인식",
    STATUS: "상태 변경",
  };
  return labels[action] ?? action;
}

type ActivityMetadata = {
  count?: unknown;
  studentIds?: unknown;
  cells?: unknown;
  field?: unknown;
  date?: unknown;
  status?: unknown;
  value?: unknown;
};

type ActivityCell = {
  studentId?: unknown;
  columnId?: unknown;
  field?: unknown;
  date?: unknown;
  value?: unknown;
  lessonPosition?: unknown;
};

function formatActivitySummary(log: ActivityLogRow) {
  const metadata = parseActivityMetadata(log.metadata);

  if (log.action === "BULK_UPDATE") {
    const summary = formatBulkActivitySummary(log, metadata);
    if (summary) return summary;
  }

  if (hasRawSheetColumnId(log.summary)) {
    const cellCount = numberValue(metadata.count) ?? countFromSummary(log.summary);
    const studentCount = arrayCount(metadata.studentIds);
    return joinSummary("학생 셀 일괄 수정", [
      cellCount ? `${cellCount}칸` : null,
      studentCount ? `${studentCount}명` : null,
    ]);
  }

  return cleanActivityText(log.summary);
}

function formatBulkActivitySummary(log: ActivityLogRow, metadata: ActivityMetadata) {
  if (log.entityType === "AttendanceRecord" || log.entityType === "AssignmentRecord") {
    const label = log.entityType === "AttendanceRecord" ? "출석" : "과제";
    const date = stringValue(metadata.date);
    const status = statusLabel(stringValue(metadata.status));
    const studentCount = arrayCount(metadata.studentIds);
    return joinSummary(`${label} 일괄 변경`, [
      date,
      status,
      studentCount ? `${studentCount}명` : null,
    ]);
  }

  const cells = parseActivityCells(metadata.cells);
  if (cells.length > 0) {
    const label = dominantCellLabel(cells);
    const date = commonString(cells.map((cell) => stringValue(cell.date)));
    const lessonPosition = commonString(cells.map((cell) => stringValue(cell.lessonPosition)));
    const value = commonString(cells.map((cell) => stringValue(cell.value)));
    const studentCount = arrayCount(metadata.studentIds) ?? uniqueCount(cells.map((cell) => stringValue(cell.studentId)));
    const cellCount = numberValue(metadata.count) ?? cells.length;
    const target = lessonPosition ? `${lessonPosition}차시 ${label}` : label;
    return joinSummary(`${target} 일괄 수정`, [
      date,
      `${cellCount}칸`,
      studentCount ? `${studentCount}명` : null,
      value ? `값 "${clipActivityValue(value)}"` : null,
    ]);
  }

  if (hasRawSheetColumnId(log.summary)) {
    const cellCount = numberValue(metadata.count) ?? countFromSummary(log.summary);
    const studentCount = arrayCount(metadata.studentIds);
    return joinSummary("학생 셀 일괄 수정", [
      cellCount ? `${cellCount}칸` : null,
      studentCount ? `${studentCount}명` : null,
    ]);
  }

  return cleanActivityText(log.summary);
}

function parseActivityMetadata(value: string | null): ActivityMetadata {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? (parsed as ActivityMetadata) : {};
  } catch {
    return {};
  }
}

function joinSummary(title: string, details: Array<string | null>) {
  const clean = details.filter((detail): detail is string => Boolean(detail));
  return clean.length > 0 ? `${title}: ${clean.join(" / ")}` : title;
}

function parseActivityCells(value: unknown): ActivityCell[] {
  if (!Array.isArray(value)) return [];
  return value.filter((cell): cell is ActivityCell => Boolean(cell && typeof cell === "object"));
}

function dominantCellLabel(cells: ActivityCell[]) {
  const counts = new Map<string, number>();
  for (const cell of cells) {
    const label = fieldLabel(stringValue(cell.field) || inferFieldFromColumnId(stringValue(cell.columnId)) || "");
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "학생 셀";
}

function fieldLabel(value: string) {
  const labels: Record<string, string> = {
    name: "이름",
    phone: "학생 연락처",
    parentPhone: "보호자 연락처",
    schoolName: "학교",
    grade: "학년",
    classGroup: "반",
    subject: "과목",
    currentLevel: "레벨",
    memo: "메모",
    attendance: "출석",
    assignment: "과제",
    test: "테스트",
    score: "성적",
  };
  return labels[value] ?? "학생 셀";
}

function inferFieldFromColumnId(value: string) {
  if (value.includes("_attendance")) return "attendance";
  if (value.includes("_assignment")) return "assignment";
  if (value.includes("_test")) return "test";
  return "";
}

function statusLabel(value: string) {
  const labels: Record<string, string> = {
    PRESENT: "출석",
    ABSENT: "결석",
    LATE: "지각",
    SUBMITTED: "제출",
    MISSING: "미제출",
    DONE: "완료",
    UNCHECKED: "미체크",
    o: "O",
    x: "X",
  };
  return labels[value] ?? value;
}

function cleanActivityText(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function stringValue(value: unknown) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function numberValue(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function arrayCount(value: unknown) {
  return Array.isArray(value) && value.length > 0 ? value.length : null;
}

function uniqueCount(values: string[]) {
  const count = new Set(values.filter(Boolean)).size;
  return count > 0 ? count : null;
}

function commonString(values: string[]) {
  const clean = values.filter(Boolean);
  if (clean.length === 0) return "";
  const first = clean[0];
  return clean.every((value) => value === first) ? first : "";
}

function countFromSummary(value: string) {
  const restMatch = value.match(/외\s+(\d+)건/);
  if (restMatch) return Number(restMatch[1]) + 4;
  const countMatch = value.match(/(\d+)건/);
  return countMatch ? Number(countMatch[1]) : null;
}

function hasRawSheetColumnId(value: string) {
  return /\bls_[A-Za-z0-9_-]+/.test(value);
}

function clipActivityValue(value: string) {
  const clean = cleanActivityText(value);
  return clean.length > 40 ? `${clean.slice(0, 40)}...` : clean || "빈 값";
}

function formatDateTime(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("ko-KR", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

const page: CSSProperties = { padding: 12, color: "var(--asc-text)", background: "var(--asc-bg-subtle)", minHeight: "100vh" };
const container: CSSProperties = { width: "100%", maxWidth: "none", margin: 0, display: "flex", flexDirection: "column", gap: 10 };
const hero: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 10, alignItems: "stretch", background: "var(--asc-surface)", border: surfaceBorder, borderRadius: "var(--asc-radius-lg)", padding: "10px 12px", boxShadow: "var(--asc-shadow-sm)" };
const statsGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(5, minmax(132px, 1fr))", gap: 8 };
const statCard: CSSProperties = { background: "var(--asc-surface)", border: surfaceBorder, borderRadius: "var(--asc-radius-lg)", padding: 10, display: "flex", flexDirection: "column", gap: 4, boxShadow: "var(--asc-shadow-sm)" };
const warnCard: CSSProperties = { background: "var(--asc-warning-soft)" };
const dangerCard: CSSProperties = { background: "var(--asc-danger-soft)" };
const grid: CSSProperties = { display: "grid", gridTemplateColumns: "1.1fr .9fr", gap: 10 };
const panel: CSSProperties = { background: "var(--asc-surface)", border: surfaceBorder, borderRadius: "var(--asc-radius-lg)", padding: 12, boxShadow: "var(--asc-shadow-sm)" };
const panelHead: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 8 };
const panelTitle: CSSProperties = { margin: 0, fontSize: 16, fontWeight: 950 };
const panelDesc: CSSProperties = { margin: "3px 0 0", color: "var(--asc-text-muted)", fontSize: 13 };
const buttonRow: CSSProperties = { display: "flex", gap: 6, flexWrap: "wrap" };
const primaryButton: CSSProperties = { background: "var(--asc-primary)", color: "#fff", border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", padding: "8px 11px", textDecoration: "none", fontWeight: 950 };
const secondaryButton: CSSProperties = { background: "var(--asc-bg-subtle)", color: "var(--asc-text)", border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", padding: "8px 11px", textDecoration: "none", fontWeight: 950 };
const disabledButton: CSSProperties = { ...secondaryButton, color: "var(--asc-text-muted)", background: "var(--asc-bg-subtle)" };
const hint: CSSProperties = { margin: "8px 0 0", color: "var(--asc-text-muted)", fontSize: 13 };
const shortcutGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 };
const shortcut: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", padding: "9px 10px", textDecoration: "none", color: "var(--asc-text)", fontWeight: 900, background: "var(--asc-bg-subtle)" };
