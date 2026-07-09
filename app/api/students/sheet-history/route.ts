import { NextResponse } from "next/server";
import { ensureActivityLogTable, type ActivityLogRow } from "@/lib/activityLog";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type HistoryMetadata = {
  studentId?: unknown;
  studentIds?: unknown;
  field?: unknown;
  date?: unknown;
  columnId?: unknown;
  examId?: unknown;
  classTestId?: unknown;
  classLessonId?: unknown;
  lessonPosition?: unknown;
  value?: unknown;
  count?: unknown;
  cells?: unknown;
};

export async function GET(request: Request) {
  const user = await requireUser();
  const { searchParams } = new URL(request.url);
  const studentId = searchParams.get("studentId")?.trim() ?? "";
  const field = searchParams.get("field")?.trim() ?? "";
  const date = searchParams.get("date")?.trim() ?? "";
  const columnId = searchParams.get("columnId")?.trim() ?? "";
  const examId = searchParams.get("examId")?.trim() ?? "";
  const classTestId = searchParams.get("classTestId")?.trim() ?? "";
  const classLessonId = searchParams.get("classLessonId")?.trim() ?? "";
  const lessonPosition = searchParams.get("lessonPosition")?.trim() ?? "";

  if (!studentId) {
    return NextResponse.json({ logs: [] });
  }

  await ensureActivityLogTable();

  const rows = await prisma.$queryRawUnsafe<ActivityLogRow[]>(
    `
      SELECT "id", "academyId", "actorId", "actorName", "actorRole",
             "action", "entityType", "entityId", "summary", "metadata", "createdAt"
      FROM "ActivityLog"
      WHERE "academyId" = ?
        AND ("entityId" = ? OR "metadata" LIKE ?)
      ORDER BY "createdAt" DESC
      LIMIT 80
    `,
    user.academyId,
    studentId,
    `%${studentId}%`
  );

  const filters = { studentId, field, date, columnId, examId, classTestId, classLessonId, lessonPosition };
  const logs = rows
    .map((row) => {
      const metadata = parseMetadata(row.metadata);
      const match = matchHistoryMetadata(metadata, filters);
      return { row, metadata, score: match.score, value: match.value };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || new Date(b.row.createdAt).getTime() - new Date(a.row.createdAt).getTime())
    .slice(0, 12)
    .map((item) => ({
      id: item.row.id,
      actorName: item.row.actorName ?? "시스템",
      actorRole: item.row.actorRole,
      action: item.row.action,
      entityType: item.row.entityType,
      summary: formatHistorySummary(item.row, item.metadata, filters, item.value),
      detail: formatHistoryDetail(item.row, item.metadata, item.value),
      value: item.value,
      createdAt: new Date(item.row.createdAt).toISOString(),
    }));

  return NextResponse.json({ logs });
}

function parseMetadata(value: string | null): HistoryMetadata {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? (parsed as HistoryMetadata) : {};
  } catch {
    return {};
  }
}

function matchHistoryMetadata(
  metadata: HistoryMetadata,
  filters: {
    studentId: string;
    field: string;
    date: string;
    columnId: string;
    examId: string;
    classTestId: string;
    classLessonId: string;
    lessonPosition: string;
  }
) {
  const directStudentMatch = metadata.studentId === filters.studentId;
  const bulkStudentMatch = Array.isArray(metadata.studentIds) && metadata.studentIds.includes(filters.studentId);
  const cellMatches = Array.isArray(metadata.cells)
    ? metadata.cells
        .filter((cell): cell is HistoryMetadata => Boolean(cell && typeof cell === "object"))
        .filter((cell) => cell.studentId === filters.studentId)
    : [];

  if (!directStudentMatch && !bulkStudentMatch && cellMatches.length === 0) return { score: 0, value: null as string | null };
  if (!filters.field && !filters.columnId && !filters.date && !filters.examId && !filters.classTestId) return { score: 20, value: null as string | null };

  const bestCell = cellMatches
    .map((cell) => ({ cell, score: cellMatchScore(cell, filters) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)[0];
  if (bestCell) return { score: 100 + bestCell.score, value: stringValue(bestCell.cell.value) };

  let score = directStudentMatch ? 12 : 8;
  if (filters.field && metadata.field === filters.field) score += 18;
  if (filters.date && metadata.date === filters.date) score += 18;
  if (filters.columnId && metadata.columnId === filters.columnId) score += 18;
  if (filters.examId && metadata.examId === filters.examId) score += 18;
  if (filters.classTestId && metadata.classTestId === filters.classTestId) score += 12;
  if (filters.classLessonId && metadata.classLessonId === filters.classLessonId) score += 10;
  if (filters.lessonPosition && String(metadata.lessonPosition ?? "") === filters.lessonPosition) score += 8;

  const hasSpecificFilter = Boolean(filters.field || filters.columnId || filters.date || filters.examId || filters.classTestId || filters.classLessonId);
  if (hasSpecificFilter && score <= 12) {
    if (bulkStudentMatch) return { score: 2, value: null as string | null };
    return { score: 0, value: null as string | null };
  }
  return { score, value: stringValue(metadata.value) };
}

function cellMatchScore(cell: HistoryMetadata, filters: { field: string; date: string; columnId: string; examId: string; classTestId: string; classLessonId: string; lessonPosition: string }) {
  let score = 1;
  if (filters.field && cell.field !== filters.field) return 0;
  if (filters.columnId && cell.columnId === filters.columnId) score += 18;
  if (filters.date && cell.date === filters.date) score += 18;
  if (filters.examId && cell.examId === filters.examId) score += 18;
  if (filters.classTestId && cell.classTestId === filters.classTestId) score += 12;
  if (filters.classLessonId && cell.classLessonId === filters.classLessonId) score += 10;
  if (filters.lessonPosition && String(cell.lessonPosition ?? "") === filters.lessonPosition) score += 8;
  return score > 1 ? score : 0;
}

function stringValue(value: unknown) {
  if (value === null || value === undefined) return null;
  return String(value);
}

function formatHistorySummary(row: ActivityLogRow, metadata: HistoryMetadata, filters: { field: string; date: string; columnId: string; lessonPosition: string }, matchedValue: string | null) {
  const label = historyTargetLabel(metadata, filters);
  const value = matchedValue ?? stringValue(metadata.value) ?? valueFromSummary(row.summary);

  if (value !== null) {
    return `${label}을(를) "${clipDisplayValue(value)}"로 변경`;
  }

  if (row.action === "BULK_UPDATE") return `${label} 일괄 수정에 포함됨`;
  if (row.action === "DELETE") return `${label} 삭제`;
  if (row.action === "CREATE") return `${label} 추가`;
  return `${label} 수정`;
}

function formatHistoryDetail(row: ActivityLogRow, metadata: HistoryMetadata, matchedValue: string | null) {
  if (matchedValue) return null;
  if (row.action === "BULK_UPDATE" && hasRawSheetColumnId(row.summary)) {
    const count = numberValue(metadata.count) ?? countFromSummary(row.summary);
    return count ? `여러 칸을 한 번에 바꾼 기록입니다. 전체 ${count}칸 중 이 학생이 포함되었습니다.` : "여러 칸을 한 번에 바꾼 기록입니다.";
  }
  if (hasRawSheetColumnId(row.summary)) return null;
  const cleaned = row.summary.replace(/\s+/g, " ").trim();
  return cleaned.length > 90 ? `${cleaned.slice(0, 90)}...` : cleaned;
}

function historyTargetLabel(metadata: HistoryMetadata, filters: { field: string; date: string; columnId: string; lessonPosition: string }) {
  const field = String(metadata.field ?? filters.field ?? "");
  const columnId = String(metadata.columnId ?? filters.columnId ?? "");
  const lessonPosition = String(metadata.lessonPosition ?? filters.lessonPosition ?? "");
  const label = fieldLabel(field || columnId);

  if (lessonPosition) return `${lessonPosition}차시 ${label}`;
  if (filters.date || metadata.date) return `${String(metadata.date ?? filters.date)} ${label}`;
  return label;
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

  if (labels[value]) return labels[value];
  if (value.startsWith("ls_")) return "차시 셀";
  return value || "학생 정보";
}

function valueFromSummary(summary: string) {
  if (hasRawSheetColumnId(summary)) return null;
  const match = summary.match(/(?:→|->)\s*([^,]+)$/);
  return match?.[1]?.trim() || null;
}

function hasRawSheetColumnId(value: string) {
  return /\bls_[A-Za-z0-9_-]+/.test(value);
}

function numberValue(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function countFromSummary(value: string) {
  const restMatch = value.match(/외\s+(\d+)건/);
  if (restMatch) return Number(restMatch[1]) + 4;
  const countMatch = value.match(/(\d+)건/);
  return countMatch ? Number(countMatch[1]) : null;
}

function clipDisplayValue(value: string) {
  const clean = value.replace(/\s+/g, " ").trim();
  if (!clean) return "빈 값";
  return clean.length > 80 ? `${clean.slice(0, 80)}...` : clean;
}
