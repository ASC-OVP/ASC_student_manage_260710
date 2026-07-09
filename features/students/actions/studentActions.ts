"use server";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import {
  defaultAssignmentSheetOptions,
  defaultAttendanceSheetOptions,
  normalizeSheetOptions,
  studentSheetOptionSettingKeys,
} from "@/lib/studentSheetOptions";
import {
  normalizeCustomCellValues,
  normalizeCustomColumnId,
  normalizeCustomColumns,
  studentSheetCustomSettingKeys,
} from "@/lib/studentSheetCustomColumns";
import { ClassGroupStatus, MemoType, Prisma, StudentStatus, StudentTestScoreSource } from "@prisma/client";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { recordActivity } from "@/lib/activityLog";
import { todayKoreaDate } from "@/lib/date";
import { formatPhoneNumber } from "@/lib/phone";

const STUDENT_STATUSES = Object.values(StudentStatus) as StudentStatus[];
const MEMO_TYPES = Object.values(MemoType) as MemoType[];
const CLASS_GROUP_STATUSES = Object.values(ClassGroupStatus) as ClassGroupStatus[];

type ClassLessonInput = {
  position: number;
  title: string;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  memo: string | null;
};

type StudentExcelUploadRow = {
  name?: string;
  phone?: string;
  parentPhone?: string;
  schoolName?: string;
  grade?: string;
  classGroupId?: string;
  classGroupIds?: string[];
  subject?: string;
  currentLevel?: string;
  status?: string;
  memo?: string;
};

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return value ? String(value).trim() : "";
}

function nullableText(formData: FormData, key: string) {
  const value = text(formData, key);
  return value.length > 0 ? value : null;
}

function nullablePhoneText(formData: FormData, key: string) {
  const value = formatPhoneNumber(text(formData, key));
  return value.length > 0 ? value : null;
}

function nullablePhoneValue(value: string | null) {
  if (!value) return null;
  const formatted = formatPhoneNumber(value);
  return formatted.length > 0 ? formatted : null;
}

function numberValue(formData: FormData, key: string) {
  const value = text(formData, key);
  if (!value) return undefined;

  const num = Number(value);
  return Number.isNaN(num) ? undefined : num;
}

function cleanId(value: string | null) {
  if (!value || value === "none" || value === "-") return null;
  return value;
}

function cleanIds(values: FormDataEntryValue[]) {
  return Array.from(
    new Set(
      values
        .map((value) => cleanId(String(value).trim()))
        .filter((value): value is string => Boolean(value))
    )
  );
}

function cleanIdArray(values: unknown) {
  const rawValues = Array.isArray(values)
    ? values
    : typeof values === "string"
      ? values.split(",")
      : [];
  return Array.from(
    new Set(
      rawValues
        .map((value) => cleanId(String(value ?? "").trim()))
        .filter((value): value is string => Boolean(value))
    )
  );
}

function classGroupIdsFromFormData(formData: FormData) {
  const selectedIds = cleanIds(formData.getAll("classGroupIds"));
  const csvIds = cleanIdArray(text(formData, "classGroupIds"));
  const legacyId = cleanId(nullableText(formData, "classGroupId"));
  return selectedIds.length > 0 || csvIds.length > 0 || formData.has("classGroupIds") ? [...new Set([...selectedIds, ...csvIds])] : legacyId ? [legacyId] : [];
}

function classAssistantIds(formData: FormData) {
  const selectedIds = cleanIds(formData.getAll("assistantIds"));
  const legacyId = cleanId(nullableText(formData, "assistantId"));
  return selectedIds.length > 0 || formData.has("assistantIds") ? selectedIds : legacyId ? [legacyId] : [];
}

function backPath(formData: FormData, fallback: string) {
  const value = text(formData, "back") || text(formData, "from");
  return value || fallback;
}

function enumValue<T extends string>(value: string, values: readonly T[], fallback: T) {
  return values.includes(value as T) ? (value as T) : fallback;
}

function sheetStatusValue(value: string, fallback: string) {
  if (!value) return fallback;
  const cleaned = value.trim().slice(0, 48);
  return cleaned || fallback;
}

function detailStatusValue(value: string, fallback: string) {
  if (!value) return fallback;
  return /^[A-Za-z0-9_-]{1,40}$/.test(value) ? value : fallback;
}

function studentSheetFieldLabel(field: string) {
  const labels: Record<string, string> = {
    name: "이름",
    phone: "학생 연락처",
    parentPhone: "학부모 연락처",
    schoolName: "학교",
    grade: "학년",
    subject: "과목",
    currentLevel: "현재 레벨",
    memo: "기본 메모",
    attendance: "출석",
    assignment: "과제",
    test: "성적",
  };
  return labels[field] ?? field;
}

function clipActivityValue(value: string | null | undefined) {
  const textValue = String(value ?? "").trim();
  if (!textValue) return "빈 값";
  return textValue.length > 30 ? `${textValue.slice(0, 30)}...` : textValue;
}

function lessonCellContext(cell: { field: string; date: string; value: string; examId: string | null; classTestId: string | null }, labels: { examById: Map<string, string>; classTestById: Map<string, string> }) {
  if (cell.field === "test") {
    const title = (cell.examId && labels.examById.get(cell.examId)) || (cell.classTestId && labels.classTestById.get(cell.classTestId)) || "시험";
    return `${title} / ${clipActivityValue(cell.value)}`;
  }
  return `${cell.date} / ${clipActivityValue(cell.value)}`;
}

function summarizeLessonCellActivity(cells: Array<{ studentId: string; field: string; date: string; value: string; examId: string | null; classTestId: string | null }>, studentNameById: Map<string, string>, labels: { examById: Map<string, string>; classTestById: Map<string, string> }) {
  const previews = cells.slice(0, 4).map((cell) => {
    const studentName = studentNameById.get(cell.studentId) ?? cell.studentId;
    return `${studentName} ${studentSheetFieldLabel(cell.field)}(${lessonCellContext(cell, labels)})`;
  });
  const rest = cells.length > previews.length ? ` 외 ${cells.length - previews.length}건` : "";
  return `학생 셀 수정: ${previews.join(", ")}${rest}`;
}

function uploadStudentStatus(value: string | undefined | null) {
  const normalized = String(value ?? "").trim().toUpperCase();
  if (!normalized) return StudentStatus.ACTIVE;
  const koreanMap: Record<string, StudentStatus> = {
    "\uC7AC\uC6D0": StudentStatus.ACTIVE,
    "\uD65C\uC131": StudentStatus.ACTIVE,
    "\uC8FC\uC758": StudentStatus.WATCH,
    "\uC9D1\uC911\uAD00\uB9AC": StudentStatus.WATCH,
    "\uD734\uC6D0": StudentStatus.PAUSED,
    "\uC911\uB2E8": StudentStatus.PAUSED,
    "\uD1F4\uC6D0": StudentStatus.LEFT,
  };
  if (normalized in koreanMap) return koreanMap[normalized];
  return enumValue(normalized, STUDENT_STATUSES, StudentStatus.ACTIVE);
}

function decimalValue(formData: FormData, key: string) {
  const value = text(formData, key);
  if (!value) return null;

  const num = Number(value);
  return Number.isNaN(num) ? null : num;
}

function canManageClassGroups(role: string) {
  return role === "ADMIN" || role === "MANAGER" || role === "TEACHER";
}

function canManageStudents(role: string) {
  return role === "ADMIN" || role === "MANAGER" || role === "TEACHER" || role === "ASSISTANT";
}

async function findClassGroupForAcademy(academyId: string, classGroupId: string | null) {
  if (!classGroupId) return null;

  return prisma.classGroup.findFirst({
    where: { id: classGroupId, academyId },
    select: { id: true, teacherId: true },
  });
}

async function findClassGroupsForAcademy(academyId: string, classGroupIds: string[]) {
  if (classGroupIds.length === 0) return [];
  return prisma.classGroup.findMany({
    where: { id: { in: classGroupIds }, academyId },
    select: { id: true, teacherId: true },
  });
}

async function syncStudentClasses(
  tx: Prisma.TransactionClient,
  academyId: string,
  studentId: string,
  classGroupIds: string[]
) {
  const today = todayKoreaDate();
  const uniqueClassGroupIds = Array.from(new Set(classGroupIds));

  await tx.studentClass.updateMany({
    where: {
      academyId,
      studentId,
      status: "ACTIVE",
      ...(uniqueClassGroupIds.length > 0 ? { classGroupId: { notIn: uniqueClassGroupIds } } : {}),
    },
    data: {
      status: "LEFT",
      isPrimary: false,
      leftAt: today,
    },
  });

  if (uniqueClassGroupIds.length === 0) return;

  await tx.studentClass.updateMany({
    where: { academyId, studentId, classGroupId: { in: uniqueClassGroupIds } },
    data: { status: "ACTIVE", leftAt: null, isPrimary: false },
  });

  for (const [index, classGroupId] of uniqueClassGroupIds.entries()) {
    await tx.studentClass.upsert({
      where: { studentId_classGroupId: { studentId, classGroupId } },
      update: {
        status: "ACTIVE",
        leftAt: null,
        isPrimary: index === 0,
      },
      create: {
        academyId,
        studentId,
        classGroupId,
        isPrimary: index === 0,
        status: "ACTIVE",
        joinedAt: today,
      },
    });
  }
}

async function validateAssistantIds(academyId: string, assistantIds: string[]) {
  if (assistantIds.length === 0) return;

  const assistants = await prisma.user.findMany({
    where: { id: { in: assistantIds }, academyId, role: "ASSISTANT", isActive: true },
    select: { id: true, name: true },
  });

  if (assistants.length !== assistantIds.length) {
    throw new Error("담당 조교 정보를 확인해 주세요.");
  }
}

async function syncClassGroupAssistants(
  tx: Prisma.TransactionClient,
  academyId: string,
  classGroupId: string,
  assistantIds: string[]
) {
  await tx.classGroupAssistant.deleteMany({
    where: { academyId, classGroupId },
  });

  if (assistantIds.length === 0) return;

  await tx.classGroupAssistant.createMany({
    data: assistantIds.map((assistantId) => ({
      academyId,
      classGroupId,
      assistantId,
    })),
  });
}

export async function createStudent(formData: FormData) {
  const user = await requireUser();

  const name = text(formData, "name");
  const phone = nullablePhoneText(formData, "phone");
  const parentPhone = nullablePhoneText(formData, "parentPhone");
  const schoolName = nullableText(formData, "schoolName");
  const grade = nullableText(formData, "grade");
  const subject = nullableText(formData, "subject");
  const currentLevel = nullableText(formData, "currentLevel");
  const status = enumValue(text(formData, "status"), STUDENT_STATUSES, StudentStatus.ACTIVE);
  const memo = nullableText(formData, "memo");
  const teacherId = cleanId(nullableText(formData, "teacherId"));
  const assistantId = cleanId(nullableText(formData, "assistantId"));
  const classGroupIds = classGroupIdsFromFormData(formData);

  if (!name) {
    throw new Error("학생 이름은 필수입니다.");
  }

  const classGroups = await findClassGroupsForAcademy(user.academyId, classGroupIds);
  if (classGroups.length !== classGroupIds.length) {
    throw new Error("소속 반 정보를 확인할 수 없습니다.");
  }
  const primaryClassGroup = classGroupIds.length > 0 ? classGroups.find((classGroup) => classGroup.id === classGroupIds[0]) ?? null : null;

  let createdStudentId = "";
  let createdStudentName = "";

  await prisma.$transaction(async (tx) => {
    const student = await tx.student.create({
      data: {
        academyId: user.academyId,
        name,
        phone,
        parentPhone,
        schoolName,
        grade,
        subject,
        currentLevel,
        status,
        memo,
        teacherId: teacherId ?? primaryClassGroup?.teacherId ?? null,
        assistantId,
      },
    });
    createdStudentId = student.id;
    createdStudentName = student.name;

    await syncStudentClasses(tx, user.academyId, student.id, classGroupIds);
  });

  if (createdStudentId) {
    await recordActivity({
      actor: user,
      action: "CREATE",
      entityType: "Student",
      entityId: createdStudentId,
      summary: `학생 생성: ${createdStudentName}`,
    });
  }

  revalidatePath("/students");
  redirect(primaryClassGroup ? `/students?classGroupId=${encodeURIComponent(primaryClassGroup.id)}` : "/students?classGroupId=all");
}

export async function updateStudent(formData: FormData) {
  const user = await requireUser();

  const id = text(formData, "id") || text(formData, "studentId");
  const name = text(formData, "name");
  const phone = nullablePhoneText(formData, "phone");
  const parentPhone = nullablePhoneText(formData, "parentPhone");
  const schoolName = nullableText(formData, "schoolName");
  const grade = nullableText(formData, "grade");
  const subject = nullableText(formData, "subject");
  const currentLevel = nullableText(formData, "currentLevel");
  const status = enumValue(text(formData, "status"), STUDENT_STATUSES, StudentStatus.ACTIVE);
  const memo = nullableText(formData, "memo");
  const teacherId = cleanId(nullableText(formData, "teacherId"));
  const assistantId = cleanId(nullableText(formData, "assistantId"));
  const classGroupIds = classGroupIdsFromFormData(formData);
  const shouldUpdateClassGroup = formData.has("classGroupId") || formData.has("classGroupIds");

  if (!id) {
    throw new Error("수정할 학생이 없습니다.");
  }

  if (!name) {
    throw new Error("학생 이름은 필수입니다.");
  }

  const student = await prisma.student.findFirst({
    where: { id, academyId: user.academyId },
    select: { id: true, name: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  const classGroups = await findClassGroupsForAcademy(user.academyId, classGroupIds);
  if (classGroups.length !== classGroupIds.length) {
    throw new Error("소속 반 정보를 확인할 수 없습니다.");
  }
  const primaryClassGroup = classGroupIds.length > 0 ? classGroups.find((classGroup) => classGroup.id === classGroupIds[0]) ?? null : null;

  await prisma.$transaction(async (tx) => {
    await tx.student.update({
      where: { id },
      data: {
        name,
        phone,
        parentPhone,
        schoolName,
        grade,
        subject,
        currentLevel,
        status,
        memo,
        teacherId: teacherId ?? primaryClassGroup?.teacherId ?? null,
        assistantId,
      },
    });

    if (shouldUpdateClassGroup) {
      await syncStudentClasses(tx, user.academyId, id, classGroupIds);
    }
  });

  await recordActivity({
    actor: user,
    action: "UPDATE",
    entityType: "Student",
    entityId: id,
    summary: `학생 정보 수정: ${name}`,
  });

  revalidatePath("/students");
  revalidatePath(`/students/${id}`);
  redirect(`/students/${id}`);
}

export async function deleteStudent(formData: FormData) {
  const user = await requireUser();
  const id = text(formData, "id") || text(formData, "studentId");

  if (!id) {
    throw new Error("삭제할 학생이 없습니다.");
  }

  const student = await prisma.student.findFirst({
    where: { id, academyId: user.academyId },
    select: { id: true, name: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  await prisma.student.delete({ where: { id } });

  await recordActivity({
    actor: user,
    action: "DELETE",
    entityType: "Student",
    entityId: id,
    summary: `학생 삭제: ${student.name}`,
  });

  revalidatePath("/students");
  revalidatePath("/memos");
  redirect("/students");
}

export async function createStudentFromSheet(formData: FormData) {
  const user = await requireUser();
  if (!canManageStudents(user.role)) {
    throw new Error("학생을 추가할 권한이 없습니다.");
  }

  const name = text(formData, "name");
  const phone = nullablePhoneText(formData, "phone");
  const parentPhone = nullablePhoneText(formData, "parentPhone");
  const schoolName = nullableText(formData, "schoolName");
  const grade = nullableText(formData, "grade");
  const subject = nullableText(formData, "subject");
  const currentLevel = nullableText(formData, "currentLevel");
  const memo = nullableText(formData, "memo");
  const teacherId = cleanId(nullableText(formData, "teacherId"));
  const assistantId = cleanId(nullableText(formData, "assistantId"));
  const classGroupIds = classGroupIdsFromFormData(formData);

  if (!name) {
    throw new Error("학생 이름은 필수입니다.");
  }

  const classGroups = await findClassGroupsForAcademy(user.academyId, classGroupIds);
  if (classGroups.length !== classGroupIds.length) {
    throw new Error("소속 반 정보를 확인할 수 없습니다.");
  }
  const primaryClassGroup = classGroupIds.length > 0 ? classGroups.find((classGroup) => classGroup.id === classGroupIds[0]) ?? null : null;

  let createdStudentId = "";
  let createdStudentName = "";

  await prisma.$transaction(async (tx) => {
    const student = await tx.student.create({
      data: {
        academyId: user.academyId,
        name,
        phone,
        parentPhone,
        schoolName,
        grade,
        subject,
        currentLevel,
        memo,
        teacherId: teacherId ?? primaryClassGroup?.teacherId ?? null,
        assistantId,
      },
    });
    createdStudentId = student.id;
    createdStudentName = student.name;

    await syncStudentClasses(tx, user.academyId, student.id, classGroupIds);
  });

  if (createdStudentId) {
    await recordActivity({
      actor: user,
      action: "CREATE",
      entityType: "Student",
      entityId: createdStudentId,
      summary: `시트에서 학생 추가: ${createdStudentName}`,
    });
  }

  revalidatePath("/students");
}

export async function createStudentsFromExcelUpload(formData: FormData) {
  const user = await requireUser();
  if (!canManageStudents(user.role)) {
    throw new Error("학생을 등록할 권한이 없습니다.");
  }

  const rawRows = text(formData, "rows");
  let parsedRows: StudentExcelUploadRow[];
  try {
    parsedRows = JSON.parse(rawRows) as StudentExcelUploadRow[];
  } catch {
    throw new Error("업로드 데이터를 읽을 수 없습니다.");
  }

  if (!Array.isArray(parsedRows)) {
    throw new Error("업로드 데이터 형식이 올바르지 않습니다.");
  }

  const rows = parsedRows
    .map((row) => ({
      name: String(row?.name ?? "").trim().slice(0, 80),
      phone: formatPhoneNumber(String(row?.phone ?? "").trim()).slice(0, 40),
      parentPhone: formatPhoneNumber(String(row?.parentPhone ?? "").trim()).slice(0, 40),
      schoolName: String(row?.schoolName ?? "").trim().slice(0, 80),
      grade: String(row?.grade ?? "").trim().slice(0, 40),
      classGroupId: cleanId(String(row?.classGroupId ?? "").trim()),
      classGroupIds: cleanIdArray(row?.classGroupIds).length > 0 ? cleanIdArray(row?.classGroupIds) : cleanIdArray(row?.classGroupId),
      subject: String(row?.subject ?? "").trim().slice(0, 80),
      currentLevel: String(row?.currentLevel ?? "").trim().slice(0, 80),
      status: String(row?.status ?? "").trim().slice(0, 40),
      memo: String(row?.memo ?? "").trim().slice(0, 1000),
    }))
    .filter((row) => Object.values(row).some((value) => String(value ?? "").trim()));

  if (rows.length === 0) {
    throw new Error("등록할 학생 데이터가 없습니다.");
  }

  if (rows.length > 300) {
    throw new Error("한 번에 최대 300명까지 등록할 수 있습니다.");
  }

  const missingNameCount = rows.filter((row) => !row.name).length;
  if (missingNameCount > 0) {
    throw new Error(`학생명이 비어 있는 행 ${missingNameCount}개가 있습니다.`);
  }

  const classGroupIds = Array.from(new Set(rows.flatMap((row) => row.classGroupIds)));
  const classGroups = classGroupIds.length
    ? await prisma.classGroup.findMany({
        where: { id: { in: classGroupIds }, academyId: user.academyId },
        select: { id: true, teacherId: true },
      })
    : [];
  const classGroupMap = new Map(classGroups.map((classGroup) => [classGroup.id, classGroup]));

  if (classGroupIds.some((id) => !classGroupMap.has(id))) {
    throw new Error("소속 반 정보를 확인할 수 없는 행이 있습니다.");
  }

  let createdCount = 0;
  await prisma.$transaction(async (tx) => {
    for (const row of rows) {
      const rowClassGroups = row.classGroupIds.map((id) => classGroupMap.get(id)).filter((classGroup): classGroup is NonNullable<typeof classGroup> => Boolean(classGroup));
      const primaryClassGroup = rowClassGroups[0] ?? null;
      const student = await tx.student.create({
        data: {
          academyId: user.academyId,
          name: row.name,
          phone: row.phone || null,
          parentPhone: row.parentPhone || null,
          schoolName: row.schoolName || null,
          grade: row.grade || null,
          subject: row.subject || null,
          currentLevel: row.currentLevel || null,
          status: uploadStudentStatus(row.status),
          memo: row.memo || null,
          teacherId: primaryClassGroup?.teacherId ?? null,
          assistantId: null,
        },
      });
      createdCount += 1;

      await syncStudentClasses(tx, user.academyId, student.id, row.classGroupIds);
    }
  });

  await recordActivity({
    actor: user,
    action: "CREATE",
    entityType: "Student",
    entityId: "bulk-excel-upload",
    summary: `엑셀 업로드 학생 일괄 등록: ${createdCount}명`,
    metadata: { createdCount },
  });

  revalidatePath("/students");
  return { createdCount };
}

export async function deleteStudentFromSheet(formData: FormData) {
  const user = await requireUser();
  if (!canManageStudents(user.role)) {
    throw new Error("학생을 삭제할 권한이 없습니다.");
  }

  const id = text(formData, "id") || text(formData, "studentId");
  if (!id) {
    throw new Error("삭제할 학생을 확인해주세요.");
  }

  const student = await prisma.student.findFirst({
    where: { id, academyId: user.academyId },
    select: { id: true, name: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  await prisma.student.delete({ where: { id } });

  await recordActivity({
    actor: user,
    action: "DELETE",
    entityType: "Student",
    entityId: id,
    summary: `시트에서 학생 삭제: ${student.name}`,
  });

  revalidatePath("/students");
  revalidatePath("/memos");
}

export async function deleteStudentsFromSheet(formData: FormData) {
  const user = await requireUser();
  if (!canManageStudents(user.role)) {
    throw new Error("학생을 삭제할 권한이 없습니다.");
  }

  const studentIds = formData.getAll("studentIds").map(String).filter(Boolean);
  if (studentIds.length === 0) {
    throw new Error("삭제할 학생을 선택해주세요.");
  }

  const students = await prisma.student.findMany({
    where: { academyId: user.academyId, id: { in: studentIds } },
    select: { id: true, name: true },
  });

  await prisma.student.deleteMany({
    where: { academyId: user.academyId, id: { in: students.map((student) => student.id) } },
  });

  await recordActivity({
    actor: user,
    action: "DELETE",
    entityType: "Student",
    summary: `학생 일괄 삭제: ${students.length}명`,
    metadata: { studentIds: students.map((student) => student.id), names: students.map((student) => student.name) },
  });

  revalidatePath("/students");
  revalidatePath("/memos");
}

export async function bulkStudentClassGroup(formData: FormData) {
  const user = await requireUser();
  if (!canManageStudents(user.role)) {
    throw new Error("학생의 반을 변경할 권한이 없습니다.");
  }

  const classGroupId = cleanId(nullableText(formData, "classGroupId"));
  const studentIds = formData.getAll("studentIds").map(String).filter(Boolean);

  if (studentIds.length === 0) {
    throw new Error("반을 이동할 학생을 선택해주세요.");
  }

  const [students, classGroup] = await Promise.all([
    prisma.student.findMany({
      where: { academyId: user.academyId, id: { in: studentIds } },
      select: { id: true },
    }),
    findClassGroupForAcademy(user.academyId, classGroupId),
  ]);

  if (classGroupId && !classGroup) {
    throw new Error("이동할 반을 찾을 수 없습니다.");
  }

  await prisma.$transaction(async (tx) => {
    const ids = students.map((student) => student.id);

    await tx.studentClass.deleteMany({
      where: { academyId: user.academyId, studentId: { in: ids } },
    });

    if (classGroup) {
      for (const studentId of ids) {
        await tx.studentClass.create({
          data: {
            academyId: user.academyId,
            studentId,
            classGroupId: classGroup.id,
            isPrimary: true,
          },
        });
      }
    }

    await tx.student.updateMany({
      where: { academyId: user.academyId, id: { in: ids } },
      data: { teacherId: classGroup?.teacherId ?? null },
    });
  });

  await recordActivity({
    actor: user,
    action: "BULK_UPDATE",
    entityType: "Student",
    summary: `학생 반 일괄 변경: ${students.length}명`,
    metadata: { classGroupId: classGroup?.id ?? null, studentIds: students.map((student) => student.id) },
  });

  revalidatePath("/students");
}

export async function bulkStudentAssistant(formData: FormData) {
  const user = await requireUser();
  if (!canManageStudents(user.role)) {
    throw new Error("담당 조교를 변경할 권한이 없습니다.");
  }

  const assistantId = cleanId(nullableText(formData, "assistantId"));
  const studentIds = formData.getAll("studentIds").map(String).filter(Boolean);

  if (studentIds.length === 0) {
    throw new Error("담당 조교를 변경할 학생을 선택해주세요.");
  }

  if (assistantId) {
    const assistant = await prisma.user.findFirst({
      where: { id: assistantId, academyId: user.academyId, role: "ASSISTANT", isActive: true },
      select: { id: true },
    });

    if (!assistant) {
      throw new Error("담당 조교를 찾을 수 없습니다.");
    }
  }

  await prisma.student.updateMany({
    where: { academyId: user.academyId, id: { in: studentIds } },
    data: { assistantId },
  });

  await recordActivity({
    actor: user,
    action: "BULK_UPDATE",
    entityType: "Student",
    summary: `담당 조교 일괄 변경: ${studentIds.length}명`,
    metadata: { assistantId: assistantId ?? null, studentIds },
  });

  revalidatePath("/students");
}

export async function createClassGroup(formData: FormData) {
  const user = await requireUser();
  if (!canManageClassGroups(user.role)) {
    throw new Error("반을 관리할 권한이 없습니다.");
  }

  const name = text(formData, "name");
  const teacherId =
    user.role === "TEACHER"
      ? user.id
      : cleanId(nullableText(formData, "teacherId"));
  const subject = nullableText(formData, "subject");
  const grade = nullableText(formData, "grade");
  const startDate = nullableText(formData, "startDate");
  const endDate = nullableText(formData, "endDate");
  const daysOfWeek = nullableText(formData, "daysOfWeek");
  const startTime = nullableText(formData, "startTime");
  const endTime = nullableText(formData, "endTime");
  const room = nullableText(formData, "room");
  const schedule = nullableText(formData, "schedule") ?? compactSchedule(daysOfWeek, startTime, endTime);
  const assistantIds = classAssistantIds(formData);
  const assistantId = assistantIds[0] ?? null;
  const status = enumValue(text(formData, "status"), CLASS_GROUP_STATUSES, ClassGroupStatus.ACTIVE);
  const description = nullableText(formData, "description");

  if (!name) {
    throw new Error("반 이름을 입력해 주세요.");
  }

  await validateAssistantIds(user.academyId, assistantIds);

  let createdClassGroupId: string | null = null;

  await prisma.$transaction(async (tx) => {
    const classGroup = await tx.classGroup.create({
      data: {
        academyId: user.academyId,
        name,
        teacherId,
        assistantId,
        subject,
        grade,
        startDate,
        endDate,
        daysOfWeek,
        startTime,
        endTime,
        schedule,
        status,
        description,
      },
    });
    createdClassGroupId = classGroup.id;

    await tx.$executeRaw`UPDATE "ClassGroup" SET "room" = ${room} WHERE "id" = ${classGroup.id}`;
    await syncClassGroupAssistants(tx, user.academyId, classGroup.id, assistantIds);
  });

  await recordActivity({
    actor: user,
    action: "CREATE",
    entityType: "ClassGroup",
    entityId: createdClassGroupId,
    summary: `반 생성: ${name}`,
  });

  revalidatePath("/students");
  revalidatePath("/classes");
  revalidatePath("/calendar");
  revalidatePath("/dashboard");
}

export async function updateClassGroup(formData: FormData) {
  const user = await requireUser();
  if (!canManageClassGroups(user.role)) {
    throw new Error("반을 관리할 권한이 없습니다.");
  }

  const id = text(formData, "classGroupId");
  const name = text(formData, "name");
  const teacherId =
    user.role === "TEACHER"
      ? user.id
      : cleanId(nullableText(formData, "teacherId"));
  const subject = nullableText(formData, "subject");
  const grade = nullableText(formData, "grade");
  const startDate = nullableText(formData, "startDate");
  const endDate = nullableText(formData, "endDate");
  const daysOfWeek = nullableText(formData, "daysOfWeek");
  const startTime = nullableText(formData, "startTime");
  const endTime = nullableText(formData, "endTime");
  const room = nullableText(formData, "room");
  const schedule = nullableText(formData, "schedule") ?? compactSchedule(daysOfWeek, startTime, endTime);
  const assistantIds = classAssistantIds(formData);
  const assistantId = assistantIds[0] ?? null;
  const status = enumValue(text(formData, "status"), CLASS_GROUP_STATUSES, ClassGroupStatus.ACTIVE);
  const description = nullableText(formData, "description");

  if (!id || !name) {
    throw new Error("수정할 반 정보를 확인해 주세요.");
  }

  const target = await prisma.classGroup.findFirst({
    where: {
      id,
      academyId: user.academyId,
      ...(user.role === "TEACHER" ? { teacherId: user.id } : {}),
    },
    select: { id: true },
  });

  if (!target) {
    throw new Error("반을 찾을 수 없습니다.");
  }

  await validateAssistantIds(user.academyId, assistantIds);

  await prisma.$transaction(async (tx) => {
    await tx.classGroup.update({
      where: { id },
      data: {
        name,
        teacherId,
        assistantId,
        subject,
        grade,
        startDate,
        endDate,
        daysOfWeek,
        startTime,
        endTime,
        schedule,
        status,
        description,
      },
    });

    await tx.$executeRaw`UPDATE "ClassGroup" SET "room" = ${room} WHERE "id" = ${id}`;
    await syncClassGroupAssistants(tx, user.academyId, id, assistantIds);
  });

  await recordActivity({
    actor: user,
    action: "UPDATE",
    entityType: "ClassGroup",
    entityId: id,
    summary: `반 정보 수정: ${name}`,
  });

  revalidatePath("/students");
  revalidatePath("/classes");
  revalidatePath("/calendar");
  revalidatePath("/dashboard");
  revalidatePath(`/classes/${id}`);
}

export async function deleteClassGroup(formData: FormData) {
  const user = await requireUser();
  if (!canManageClassGroups(user.role)) {
    throw new Error("반을 관리할 권한이 없습니다.");
  }

  const id = text(formData, "classGroupId");
  if (!id) {
    throw new Error("삭제할 반을 확인해 주세요.");
  }

  const target = await prisma.classGroup.findFirst({
    where: {
      id,
      academyId: user.academyId,
      ...(user.role === "TEACHER" ? { teacherId: user.id } : {}),
    },
    select: { id: true, name: true },
  });

  if (!target) {
    throw new Error("반을 찾을 수 없습니다.");
  }

  await prisma.$transaction([
    prisma.studentClass.deleteMany({ where: { academyId: user.academyId, classGroupId: id } }),
    prisma.classGroup.delete({ where: { id } }),
  ]);

  await recordActivity({
    actor: user,
    action: "DELETE",
    entityType: "ClassGroup",
    entityId: id,
    summary: `반 삭제: ${target.name}`,
  });

  revalidatePath("/students");
  revalidatePath("/classes");
  revalidatePath("/calendar");
  revalidatePath("/dashboard");
}

function compactSchedule(daysOfWeek: string | null, startTime: string | null, endTime: string | null) {
  const time = [startTime, endTime].filter(Boolean).join("~");
  return [daysOfWeek, time].filter(Boolean).join(" ");
}

export async function updateAttendance(formData: FormData) {
  const user = await requireUser();

  const studentId = text(formData, "studentId");
  const date = text(formData, "date");
  const status = sheetStatusValue(text(formData, "status"), "PRESENT");

  if (!studentId || !date) {
    throw new Error("학생과 날짜가 필요합니다.");
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, academyId: user.academyId },
    select: { id: true, name: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  await prisma.$executeRaw`
    INSERT INTO AttendanceRecord (id, academyId, studentId, date, status, createdAt, updatedAt)
    VALUES (${randomUUID()}, ${user.academyId}, ${studentId}, ${date}, ${status}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(studentId, date) DO UPDATE SET
      status = excluded.status,
      updatedAt = CURRENT_TIMESTAMP
  `;

  await recordActivity({
    actor: user,
    action: "UPDATE",
    entityType: "AttendanceRecord",
    entityId: studentId,
    summary: `출석 변경: ${date} / ${status}`,
    metadata: { studentId, date, status },
  });

  revalidatePath("/students");
  revalidatePath(`/students/${studentId}`);
}

export async function bulkAttendance(formData: FormData) {
  const user = await requireUser();

  const date = text(formData, "date");
  const status = sheetStatusValue(text(formData, "status"), "PRESENT");
  const studentIds = formData.getAll("studentIds").map(String).filter(Boolean);

  if (!date || studentIds.length === 0) {
    throw new Error("날짜와 학생 선택이 필요합니다.");
  }

  const students = await prisma.student.findMany({
    where: {
      academyId: user.academyId,
      id: { in: studentIds },
    },
    select: { id: true },
  });

  await Promise.all(
    students.map((student) =>
      prisma.$executeRaw`
        INSERT INTO AttendanceRecord (id, academyId, studentId, date, status, createdAt, updatedAt)
        VALUES (${randomUUID()}, ${user.academyId}, ${student.id}, ${date}, ${status}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        ON CONFLICT(studentId, date) DO UPDATE SET
          status = excluded.status,
          updatedAt = CURRENT_TIMESTAMP
      `
    )
  );

  await recordActivity({
    actor: user,
    action: "BULK_UPDATE",
    entityType: "AttendanceRecord",
    summary: `출석 일괄 변경: ${date} / ${status} / ${students.length}명`,
    metadata: { studentIds: students.map((student) => student.id), date, status },
  });

  revalidatePath("/students");
}

export async function updateAssignment(formData: FormData) {
  const user = await requireUser();

  const studentId = text(formData, "studentId");
  const date = text(formData, "date");
  const title = text(formData, "title") || "과제";
  const status = sheetStatusValue(text(formData, "status"), "UNCHECKED");
  const hasScore = formData.has("score");
  const rawScore = text(formData, "score");
  const score = hasScore ? (rawScore ? Number(rawScore) : null) : undefined;

  if (!studentId || !date) {
    throw new Error("학생과 날짜가 필요합니다.");
  }

  if (hasScore && rawScore && typeof score === "number" && Number.isNaN(score)) {
    throw new Error("과제 점수는 숫자로 입력해주세요.");
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, academyId: user.academyId },
    select: { id: true, name: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  if (hasScore) {
    await prisma.$executeRaw`
      INSERT INTO AssignmentRecord (id, academyId, studentId, date, title, status, score, createdAt, updatedAt)
      VALUES (${randomUUID()}, ${user.academyId}, ${studentId}, ${date}, ${title}, ${status}, ${score}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      ON CONFLICT(studentId, date, title) DO UPDATE SET
        status = excluded.status,
        score = excluded.score,
        updatedAt = CURRENT_TIMESTAMP
    `;
  } else {
    await prisma.$executeRaw`
      INSERT INTO AssignmentRecord (id, academyId, studentId, date, title, status, score, createdAt, updatedAt)
      VALUES (${randomUUID()}, ${user.academyId}, ${studentId}, ${date}, ${title}, ${status}, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      ON CONFLICT(studentId, date, title) DO UPDATE SET
        status = excluded.status,
        updatedAt = CURRENT_TIMESTAMP
    `;
  }

  await recordActivity({
    actor: user,
    action: "UPDATE",
    entityType: "AssignmentRecord",
    entityId: studentId,
    summary: `과제 변경: ${date} / ${status}`,
    metadata: { studentId, date, title, status, score: score ?? null },
  });

  revalidatePath("/students");
  revalidatePath(`/students/${studentId}`);
}

export async function bulkAssignment(formData: FormData) {
  const user = await requireUser();

  const date = text(formData, "date");
  const status = sheetStatusValue(text(formData, "status"), "UNCHECKED");
  const studentIds = formData.getAll("studentIds").map(String).filter(Boolean);

  if (!date || studentIds.length === 0) {
    throw new Error("날짜와 학생 선택이 필요합니다.");
  }

  const students = await prisma.student.findMany({
    where: {
      academyId: user.academyId,
      id: { in: studentIds },
    },
    select: { id: true },
  });

  await Promise.all(
    students.map((student) =>
      prisma.$executeRaw`
        INSERT INTO AssignmentRecord (id, academyId, studentId, date, title, status, score, createdAt, updatedAt)
        VALUES (${randomUUID()}, ${user.academyId}, ${student.id}, ${date}, ${"과제"}, ${status}, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        ON CONFLICT(studentId, date, title) DO UPDATE SET
          status = excluded.status,
          score = NULL,
          updatedAt = CURRENT_TIMESTAMP
      `
    )
  );

  await recordActivity({
    actor: user,
    action: "BULK_UPDATE",
    entityType: "AssignmentRecord",
    summary: `과제 일괄 변경: ${date} / ${status} / ${students.length}명`,
    metadata: { studentIds: students.map((student) => student.id), date, status },
  });

  revalidatePath("/students");
}

export async function updateStudentSheetCell(formData: FormData) {
  const user = await requireUser();

  const studentId = text(formData, "studentId");
  const field = text(formData, "field");
  const rawValue = nullableText(formData, "value");
  const editableFields = ["name", "phone", "parentPhone", "schoolName", "grade", "subject", "currentLevel", "memo"] as const;
  const value = field === "phone" || field === "parentPhone" ? nullablePhoneValue(rawValue) : rawValue;

  if (!studentId || !editableFields.includes(field as (typeof editableFields)[number])) {
    throw new Error("수정할 학생 칸을 확인해주세요.");
  }

  if (field === "name" && !value) {
    throw new Error("학생 이름은 비울 수 없습니다.");
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, academyId: user.academyId },
    select: { id: true, name: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  await prisma.student.update({
    where: { id: studentId },
    data: { [field]: value },
  });

  if (field !== "memo") {
    await recordActivity({
      actor: user,
      action: "UPDATE",
      entityType: "Student",
      entityId: studentId,
      summary: `학생 셀 수정: ${student.name} / ${studentSheetFieldLabel(field)} → ${clipActivityValue(value)}`,
      metadata: { studentId, field, value },
    });
  }

  revalidatePath("/students");
  revalidatePath(`/students/${studentId}`);
}

export async function updateStudentClassGroup(formData: FormData) {
  const user = await requireUser();

  const studentId = text(formData, "studentId");
  const classGroupIds = classGroupIdsFromFormData(formData);

  if (!studentId) {
    throw new Error("반을 수정할 학생을 확인해 주세요.");
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, academyId: user.academyId },
    select: { id: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  const classGroups = await findClassGroupsForAcademy(user.academyId, classGroupIds);
  if (classGroups.length !== classGroupIds.length) {
    throw new Error("소속 반 정보를 확인할 수 없습니다.");
  }
  const primaryClassGroup = classGroupIds.length > 0 ? classGroups.find((classGroup) => classGroup.id === classGroupIds[0]) ?? null : null;

  await prisma.$transaction(async (tx) => {
    await syncStudentClasses(tx, user.academyId, studentId, classGroupIds);
    await tx.student.update({
      where: { id: studentId },
      data: { teacherId: primaryClassGroup?.teacherId ?? null },
    });
  });

  await recordActivity({
    actor: user,
    action: "UPDATE",
    entityType: "Student",
    entityId: studentId,
    summary: `학생 반 변경`,
    metadata: { studentId, classGroupIds },
  });

  revalidatePath("/students");
  revalidatePath(`/students/${studentId}`);
}

export async function updateStudentSheetOptions(formData: FormData) {
  const user = await requireUser();
  const target = text(formData, "target");
  const rawOptions = text(formData, "options");

  const defaults =
    target === "attendance"
      ? defaultAttendanceSheetOptions
      : target === "assignment"
        ? defaultAssignmentSheetOptions
        : null;
  const key =
    target === "attendance"
      ? studentSheetOptionSettingKeys.attendance
      : target === "assignment"
        ? studentSheetOptionSettingKeys.assignment
        : "";

  if (!defaults || !key) {
    throw new Error("설정할 선택지 종류를 확인해주세요.");
  }

  let parsed: unknown = null;
  try {
    parsed = rawOptions ? JSON.parse(rawOptions) : null;
  } catch {
    parsed = null;
  }

  const options = normalizeSheetOptions(parsed, defaults);
  const value = JSON.stringify(options);

  await prisma.$executeRaw`
    INSERT INTO AcademySetting (id, academyId, key, value, createdAt, updatedAt)
    VALUES (${randomUUID()}, ${user.academyId}, ${key}, ${value}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(academyId, key) DO UPDATE SET
      value = excluded.value,
      updatedAt = CURRENT_TIMESTAMP
  `;

  revalidatePath("/students");
}

export async function updateStudentSheetCustomColumns(formData: FormData) {
  const user = await requireUser();
  const rawColumns = text(formData, "columns");

  let parsed: unknown = null;
  try {
    parsed = rawColumns ? JSON.parse(rawColumns) : null;
  } catch {
    parsed = null;
  }

  const columns = normalizeCustomColumns(parsed);
  const value = JSON.stringify(columns);

  await prisma.$executeRaw`
    INSERT INTO AcademySetting (id, academyId, key, value, createdAt, updatedAt)
    VALUES (${randomUUID()}, ${user.academyId}, ${studentSheetCustomSettingKeys.columns}, ${value}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(academyId, key) DO UPDATE SET
      value = excluded.value,
      updatedAt = CURRENT_TIMESTAMP
  `;

  revalidatePath("/students");
}

export async function updateStudentSheetCustomCell(formData: FormData) {
  const user = await requireUser();

  const studentId = text(formData, "studentId");
  const columnId = normalizeCustomColumnId(text(formData, "columnId"));
  const value = text(formData, "value").slice(0, 500);

  if (!studentId || !columnId) {
    throw new Error("커스텀 열 정보를 확인해주세요.");
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, academyId: user.academyId },
    select: { id: true, name: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  const rows = await prisma.$queryRaw<Array<{ value: string }>>`
    SELECT value
    FROM AcademySetting
    WHERE academyId = ${user.academyId}
      AND key = ${studentSheetCustomSettingKeys.values}
    LIMIT 1
  `;
  const current = rows[0]?.value;
  let parsed: unknown = null;

  try {
    parsed = current ? JSON.parse(current) : null;
  } catch {
    parsed = null;
  }

  const values = normalizeCustomCellValues(parsed);
  values[studentId] = { ...(values[studentId] ?? {}), [columnId]: value };
  const nextValue = JSON.stringify(values);

  await prisma.$executeRaw`
    INSERT INTO AcademySetting (id, academyId, key, value, createdAt, updatedAt)
    VALUES (${randomUUID()}, ${user.academyId}, ${studentSheetCustomSettingKeys.values}, ${nextValue}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(academyId, key) DO UPDATE SET
      value = excluded.value,
      updatedAt = CURRENT_TIMESTAMP
  `;

  await recordActivity({
    actor: user,
    action: "UPDATE",
    entityType: "Student",
    entityId: studentId,
    summary: `학생 커스텀 셀 수정: ${student.name} ${columnId} → ${clipActivityValue(value)}`,
    metadata: { studentId, columnId, value },
  });

  revalidatePath("/students");
  revalidatePath(`/students/${studentId}`);
}

export async function updateStudentSheetCustomCells(formData: FormData) {
  const user = await requireUser();
  const rawCells = text(formData, "cells");

  let parsed: unknown = null;
  try {
    parsed = rawCells ? JSON.parse(rawCells) : null;
  } catch {
    parsed = null;
  }

  if (!Array.isArray(parsed)) {
    throw new Error("저장할 셀 정보를 확인해 주세요.");
  }

  const cells = parsed
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const raw = item as { studentId?: unknown; columnId?: unknown; value?: unknown };
      const studentId = String(raw.studentId ?? "").trim();
      const columnId = normalizeCustomColumnId(raw.columnId);
      const value = String(raw.value ?? "").slice(0, 500);
      return studentId && columnId ? { studentId, columnId, value } : null;
    })
    .filter((cell): cell is { studentId: string; columnId: string; value: string } => Boolean(cell));

  if (cells.length === 0) {
    throw new Error("저장할 셀이 없습니다.");
  }

  const studentIds = Array.from(new Set(cells.map((cell) => cell.studentId)));
  const students = await prisma.student.findMany({
    where: { id: { in: studentIds }, academyId: user.academyId },
    select: { id: true, name: true },
  });
  const allowedStudentIds = new Set(students.map((student) => student.id));
  const allowedCells = cells.filter((cell) => allowedStudentIds.has(cell.studentId));

  if (allowedCells.length === 0) {
    throw new Error("저장할 학생 정보를 확인해 주세요.");
  }

  const rows = await prisma.$queryRaw<Array<{ value: string }>>`
    SELECT value
    FROM AcademySetting
    WHERE academyId = ${user.academyId}
      AND key = ${studentSheetCustomSettingKeys.values}
    LIMIT 1
  `;
  const current = rows[0]?.value;
  let currentParsed: unknown = null;

  try {
    currentParsed = current ? JSON.parse(current) : null;
  } catch {
    currentParsed = null;
  }

  const values = normalizeCustomCellValues(currentParsed);
  for (const cell of allowedCells) {
    values[cell.studentId] = { ...(values[cell.studentId] ?? {}), [cell.columnId]: cell.value };
  }
  const nextValue = JSON.stringify(values);

  await prisma.$executeRaw`
    INSERT INTO AcademySetting (id, academyId, key, value, createdAt, updatedAt)
    VALUES (${randomUUID()}, ${user.academyId}, ${studentSheetCustomSettingKeys.values}, ${nextValue}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(academyId, key) DO UPDATE SET
      value = excluded.value,
      updatedAt = CURRENT_TIMESTAMP
  `;

  const studentNameById = new Map(students.map((student) => [student.id, student.name]));
  const customCellPreview = allowedCells.slice(0, 4).map((cell) => `${studentNameById.get(cell.studentId) ?? cell.studentId} ${cell.columnId} → ${clipActivityValue(cell.value)}`);
  const customCellRest = allowedCells.length > customCellPreview.length ? ` 외 ${allowedCells.length - customCellPreview.length}건` : "";

  await recordActivity({
    actor: user,
    action: "BULK_UPDATE",
    entityType: "Student",
    summary: `학생 커스텀 셀 수정: ${customCellPreview.join(", ")}${customCellRest}`,
    metadata: { count: allowedCells.length, studentIds, cells: allowedCells },
  });

  revalidatePath("/students");
}

export async function updateStudentLessonCells(formData: FormData) {
  const user = await requireUser();
  const rawCells = text(formData, "cells");
  const selectedClassTestId = cleanId(text(formData, "selectedClassTestId"));
  const selectedClassGroupId = cleanId(text(formData, "selectedClassGroupId"));

  let parsed: unknown = null;
  try {
    parsed = rawCells ? JSON.parse(rawCells) : null;
  } catch {
    parsed = null;
  }

  if (!Array.isArray(parsed)) throw new Error("Invalid lesson cells.");

  const cells = parsed
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const raw = item as {
        studentId?: unknown;
        date?: unknown;
        field?: unknown;
        value?: unknown;
        examId?: unknown;
        classTestId?: unknown;
        classLessonId?: unknown;
        lessonPosition?: unknown;
      };
      const studentId = String(raw.studentId ?? "").trim();
      const date = String(raw.date ?? "").trim();
      const field = String(raw.field ?? "").trim();
      const value = String(raw.value ?? "").trim().slice(0, 500);
      const examId = cleanId(String(raw.examId ?? ""));
      const classTestId = cleanId(String(raw.classTestId ?? ""));
      const classLessonId = cleanId(String(raw.classLessonId ?? ""));
      const lessonPositionNumber = Number(raw.lessonPosition);
      const lessonPosition = Number.isInteger(lessonPositionNumber) && lessonPositionNumber > 0 ? lessonPositionNumber : null;
      if (!studentId) return null;
      if (!["attendance", "assignment", "test"].includes(field)) return null;
      if (field !== "test" && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
      if (field === "test" && !examId && !classTestId) return null;
      return { studentId, date, field, value, examId, classTestId, classLessonId, lessonPosition };
    })
    .filter(
      (cell): cell is {
        studentId: string;
        date: string;
        field: string;
        value: string;
        examId: string | null;
        classTestId: string | null;
        classLessonId: string | null;
        lessonPosition: number | null;
      } => Boolean(cell)
    );

  if (cells.length === 0) throw new Error("No lesson cells to save.");

  const studentIds = Array.from(new Set(cells.map((cell) => cell.studentId)));
  const examIds = Array.from(new Set(cells.map((cell) => cell.examId).filter((examId): examId is string => Boolean(examId))));
  const classTestIds = Array.from(new Set(cells.map((cell) => cell.classTestId).filter((classTestId): classTestId is string => Boolean(classTestId))));
  const classLessonIds = Array.from(new Set(cells.map((cell) => cell.classLessonId).filter((classLessonId): classLessonId is string => Boolean(classLessonId))));

  const [students, selectedExams, selectedClassTests, classLessons] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: studentIds }, academyId: user.academyId }, select: { id: true, name: true } }),
    examIds.length > 0
      ? prisma.exam.findMany({
          where: { id: { in: examIds }, academyId: user.academyId },
          select: { id: true, title: true, classGroupId: true, classTestId: true, classLessonId: true, lessonPosition: true, totalScore: true, questionCount: true },
        })
      : Promise.resolve([]),
    classTestIds.length > 0
      ? prisma.classTest.findMany({
          where: { id: { in: classTestIds }, academyId: user.academyId, active: true },
          select: {
            id: true,
            classGroupId: true,
            classLessonId: true,
            lessonPosition: true,
            name: true,
            type: true,
            subject: true,
            totalScore: true,
            questionCount: true,
            templateType: true,
          },
        })
      : Promise.resolve([]),
    classLessonIds.length > 0
      ? prisma.classLesson.findMany({
          where: { id: { in: classLessonIds }, academyId: user.academyId },
          select: { id: true, classGroupId: true, position: true, lessonDate: true },
        })
      : Promise.resolve([]),
  ]);
  const examById = new Map(selectedExams.map((exam) => [exam.id, exam]));
  const classTestById = new Map(selectedClassTests.map((classTest) => [classTest.id, classTest]));
  const classLessonById = new Map(classLessons.map((lesson) => [lesson.id, lesson]));
  const allowedStudentIds = new Set(students.map((student) => student.id));
  const allowedCells = cells.filter((cell) => allowedStudentIds.has(cell.studentId));

  if (allowedCells.length === 0) throw new Error("No students to save.");

  await prisma.$transaction(async (tx) => {
    for (const cell of allowedCells) {
      if (cell.field === "attendance") {
        if (!cell.value) {
          await tx.attendanceRecord.deleteMany({ where: { studentId: cell.studentId, date: cell.date } });
        } else {
          await tx.attendanceRecord.upsert({
            where: { studentId_date: { studentId: cell.studentId, date: cell.date } },
            update: { status: cell.value },
            create: { academyId: user.academyId, studentId: cell.studentId, date: cell.date, status: cell.value },
          });
        }
      }

      if (cell.field === "assignment") {
        if (!cell.value) {
          await tx.assignmentRecord.deleteMany({ where: { studentId: cell.studentId, date: cell.date, title: "??" } });
        } else {
          await tx.assignmentRecord.upsert({
            where: { studentId_date_title: { studentId: cell.studentId, date: cell.date, title: "??" } },
            update: { status: cell.value },
            create: { academyId: user.academyId, studentId: cell.studentId, date: cell.date, title: "??", status: cell.value },
          });
        }
      }

      if (cell.field === "test") {
        let selectedExam = cell.examId ? examById.get(cell.examId) ?? null : null;
        const classTest = cell.classTestId ? classTestById.get(cell.classTestId) ?? null : null;

        if (!selectedExam && classTest) {
          if (selectedClassGroupId && classTest.classGroupId !== selectedClassGroupId) throw new Error("Selected test does not belong to the selected class.");
          if (selectedClassTestId && classTest.id !== selectedClassTestId) throw new Error("Selected score cell does not belong to the selected test.");
          const linkedLesson = cell.classLessonId ? classLessonById.get(cell.classLessonId) ?? null : null;
          const lessonPosition = linkedLesson?.position ?? cell.lessonPosition ?? classTest.lessonPosition ?? null;
          const lessonIdForDb = linkedLesson?.classGroupId === classTest.classGroupId ? linkedLesson.id : classTest.classLessonId;

          const examLessonFilters = [
            ...(lessonIdForDb ? [{ classLessonId: lessonIdForDb }] : []),
            ...(lessonPosition ? [{ lessonPosition }] : []),
          ];
          selectedExam = examLessonFilters.length > 0
            ? await tx.exam.findFirst({
                where: {
                  academyId: user.academyId,
                  classGroupId: classTest.classGroupId,
                  classTestId: classTest.id,
                  OR: examLessonFilters,
                },
                select: { id: true, title: true, classGroupId: true, classTestId: true, classLessonId: true, lessonPosition: true, totalScore: true, questionCount: true },
              })
            : null;

          if (!selectedExam && cell.value) {
            const examTitle = lessonPosition ? String(lessonPosition) + "\uCC28\uC2DC " + classTest.name : classTest.name;
            selectedExam = await tx.exam.create({
              data: {
                academyId: user.academyId,
                classGroupId: classTest.classGroupId,
                classTestId: classTest.id,
                classLessonId: lessonIdForDb ?? null,
                lessonPosition,
                title: examTitle,
                subject: classTest.subject,
                examDate: linkedLesson?.lessonDate ?? null,
                templateType: classTest.templateType,
                questionCount: classTest.questionCount ?? 20,
                totalScore: classTest.totalScore,
              },
              select: { id: true, title: true, classGroupId: true, classTestId: true, classLessonId: true, lessonPosition: true, totalScore: true, questionCount: true },
            });
          }
        }

        if (selectedExam?.classGroupId && selectedExam.classTestId) {
          if (selectedClassGroupId && selectedExam.classGroupId !== selectedClassGroupId) throw new Error("Selected test does not belong to the selected class.");
          if (selectedClassTestId && selectedExam.classTestId !== selectedClassTestId) throw new Error("Selected score cell does not belong to the selected test.");
          if (!cell.value) {
            await tx.studentTestScore.deleteMany({ where: { studentId: cell.studentId, examId: selectedExam.id } });
          } else {
            const numericScore = Number(cell.value);
            const score = Number.isFinite(numericScore) ? Math.round(numericScore) : null;
            const totalScore = selectedExam.totalScore ?? selectedExam.questionCount ?? 100;
            await tx.studentTestScore.upsert({
              where: { studentId_examId: { studentId: cell.studentId, examId: selectedExam.id } },
              update: { score, totalScore, source: StudentTestScoreSource.MANUAL, memo: cell.value },
              create: {
                academyId: user.academyId,
                studentId: cell.studentId,
                classGroupId: selectedExam.classGroupId,
                classTestId: selectedExam.classTestId,
                examId: selectedExam.id,
                classLessonId: selectedExam.classLessonId,
                score,
                totalScore,
                source: StudentTestScoreSource.MANUAL,
                memo: cell.value,
              },
            });
          }
        } else if (cell.date) {
          if (!cell.value) {
            await tx.scoreRecord.deleteMany({ where: { studentId: cell.studentId, date: cell.date, title: "???" } });
          } else {
            const numericScore = Number(cell.value);
            const score = Number.isInteger(numericScore) ? numericScore : null;
            await tx.scoreRecord.upsert({
              where: { studentId_date_title: { studentId: cell.studentId, date: cell.date, title: "???" } },
              update: { score, maxScore: 100, memo: cell.value },
              create: { academyId: user.academyId, studentId: cell.studentId, date: cell.date, title: "???", score, maxScore: 100, memo: cell.value },
            });
          }
        }
      }
    }
  });

  const studentNameById = new Map(students.map((student) => [student.id, student.name]));
  const examTitleById = new Map(selectedExams.map((exam) => [exam.id, exam.title]));
  const classTestNameById = new Map(selectedClassTests.map((classTest) => [classTest.id, classTest.name]));

  await recordActivity({
    actor: user,
    action: "BULK_UPDATE",
    entityType: "Student",
    summary: summarizeLessonCellActivity(allowedCells, studentNameById, { examById: examTitleById, classTestById: classTestNameById }),
    metadata: { count: allowedCells.length, studentIds, selectedClassTestId, examIds, classTestIds, cells: allowedCells },
  });

  revalidatePath("/students");
  for (const studentId of studentIds) revalidatePath("/students/" + studentId);
}
export async function saveClassLessonConfig(formData: FormData) {
  const user = await requireUser();
  const classGroupId = cleanId(text(formData, "classGroupId"));
  const rawLessons = text(formData, "lessons");

  if (!classGroupId) {
    throw new Error("차시를 저장할 반을 선택해 주세요.");
  }

  const classGroup = await prisma.classGroup.findFirst({
    where: { id: classGroupId, academyId: user.academyId },
    select: { id: true, teacherId: true },
  });

  if (!classGroup) {
    throw new Error("반 정보를 확인해 주세요.");
  }

  if (user.role === "TEACHER" && classGroup.teacherId !== user.id) {
    throw new Error("담당 반의 차시만 수정할 수 있습니다.");
  }

  let parsed: unknown = null;
  try {
    parsed = rawLessons ? JSON.parse(rawLessons) : null;
  } catch {
    parsed = null;
  }

  if (!Array.isArray(parsed)) {
    throw new Error("저장할 차시 정보를 확인해 주세요.");
  }

  const lessons = parsed
    .map((item, index): ClassLessonInput | null => {
      if (!item || typeof item !== "object") return null;
      const raw = item as { title?: unknown; date?: unknown; startTime?: unknown; endTime?: unknown; memo?: unknown };
      const title = String(raw.title ?? "").slice(0, 80);
      const date = String(raw.date ?? "").trim();
      const startTime = String(raw.startTime ?? "").trim();
      const endTime = String(raw.endTime ?? "").trim();
      const memo = String(raw.memo ?? "").trim().slice(0, 500);
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
      if (startTime && !/^\d{2}:\d{2}$/.test(startTime)) return null;
      if (endTime && !/^\d{2}:\d{2}$/.test(endTime)) return null;
      return {
        position: index + 1,
        title,
        date: date || null,
        startTime: startTime || null,
        endTime: endTime || null,
        memo: memo || null,
      };
    })
    .filter((lesson): lesson is ClassLessonInput => lesson !== null);

  if (lessons.length === 0) {
    throw new Error("저장할 차시가 없습니다.");
  }

  await prisma.$transaction(async (tx) => {
    const submittedPositions = lessons.map((lesson) => lesson.position);
    await tx.classLesson.deleteMany({
      where: {
        academyId: user.academyId,
        classGroupId,
        position: { notIn: submittedPositions },
      },
    });

    for (const lesson of lessons) {
      await tx.classLesson.upsert({
        where: { classGroupId_position: { classGroupId, position: lesson.position } },
        update: {
          title: lesson.title,
          lessonDate: lesson.date,
          startTime: lesson.startTime,
          endTime: lesson.endTime,
          memo: lesson.memo,
        },
        create: {
          academyId: user.academyId,
          classGroupId,
          position: lesson.position,
          title: lesson.title,
          lessonDate: lesson.date,
          startTime: lesson.startTime,
          endTime: lesson.endTime,
          memo: lesson.memo,
        },
      });
    }
  });

  await recordActivity({
    actor: user,
    action: "UPDATE",
    entityType: "ClassGroup",
    entityId: classGroupId,
    summary: `차시 설정 저장: ${lessons.length}개`,
    metadata: { classGroupId, lessonCount: lessons.length },
  });

  revalidatePath("/students");
  revalidatePath("/calendar");
  revalidatePath(`/classes/${classGroupId}`);
}
export async function updateScore(formData: FormData) {
  const user = await requireUser();

  const scoreRecordId = cleanId(text(formData, "scoreRecordId"));
  const studentId = text(formData, "studentId");
  const date = text(formData, "date");
  const title = text(formData, "title") || "테스트";
  const rawScore = text(formData, "score");
  const score = rawScore ? Number(rawScore) : null;
  const maxScore = numberValue(formData, "maxScore") ?? 100;

  if (!studentId || !date) {
    throw new Error("학생과 날짜가 필요합니다.");
  }

  if (rawScore && typeof score === "number" && Number.isNaN(score)) {
    throw new Error("성적은 숫자로 입력해주세요.");
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, academyId: user.academyId },
    select: { id: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  if (scoreRecordId) {
    const record = await prisma.scoreRecord.findFirst({
      where: { id: scoreRecordId, academyId: user.academyId, studentId },
      select: { id: true },
    });

    if (!record) {
      throw new Error("수정할 성적 기록을 찾을 수 없습니다.");
    }

    await prisma.scoreRecord.update({
      where: { id: scoreRecordId },
      data: { date, title, score, maxScore },
    });

    await recordActivity({
      actor: user,
      action: "UPDATE",
      entityType: "ScoreRecord",
      entityId: scoreRecordId,
      summary: `성적 수정: ${title} / ${score ?? "-"}점`,
      metadata: { studentId, date, title, score, maxScore },
    });

    revalidatePath("/students");
    revalidatePath(`/students/${studentId}`);
    return;
  }

  await prisma.scoreRecord.upsert({
    where: { studentId_date_title: { studentId, date, title } },
    update: { score, maxScore },
    create: {
      academyId: user.academyId,
      studentId,
      date,
      title,
      score,
      maxScore,
    },
  });

  await recordActivity({
    actor: user,
    action: "UPDATE",
    entityType: "ScoreRecord",
    entityId: studentId,
    summary: `성적 저장: ${title} / ${score ?? "-"}점`,
    metadata: { studentId, date, title, score, maxScore },
  });

  revalidatePath("/students");
  revalidatePath(`/students/${studentId}`);
}

export async function createMemo(formData: FormData) {
  const user = await requireUser();

  const studentId = text(formData, "studentId");
  const content = text(formData, "content");
  const type = enumValue(text(formData, "type"), MEMO_TYPES, MemoType.GENERAL);
  const isImportant = formData.get("isImportant") === "on";

  if (!studentId || !content) {
    throw new Error("학생과 메모 내용이 필요합니다.");
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, academyId: user.academyId },
    select: { id: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  await prisma.studentMemo.create({
    data: {
      studentId,
      writerId: user.id,
      type,
      content,
      isImportant,
    },
  });

  revalidatePath("/students");
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/memos");

  redirect(backPath(formData, `/students/${studentId}`));
}

// 다른 페이지들이 이름을 다르게 import해도 안 터지게 별칭 유지
export async function createStudentMemoFromSheet(formData: FormData) {
  const user = await requireUser();

  const studentId = text(formData, "studentId");
  const content = text(formData, "content");
  const type = enumValue(text(formData, "type"), MEMO_TYPES, MemoType.GENERAL);
  const isImportant = formData.get("isImportant") === "on";

  if (!studentId || !content) {
    throw new Error("학생과 메모 내용을 입력해주세요.");
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, academyId: user.academyId },
    select: { id: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  await prisma.studentMemo.create({
    data: {
      studentId,
      writerId: user.id,
      type,
      content,
      isImportant,
    },
  });

  revalidatePath("/students");
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/memos");
}

export async function addMemo(formData: FormData) {
  return createMemo(formData);
}

export async function createStudentMemo(formData: FormData) {
  return createMemo(formData);
}

export async function addStudentMemo(formData: FormData) {
  return createMemo(formData);
}

export async function updateStudentMemo(formData: FormData) {
  const user = await requireUser();

  const memoId = text(formData, "memoId");
  const type = enumValue(text(formData, "type"), MEMO_TYPES, MemoType.GENERAL);
  const content = text(formData, "content");
  const isImportant = formData.get("isImportant") === "on";
  const fallback = backPath(formData, "/students");

  if (!memoId || !content) {
    throw new Error("수정할 메모 내용을 확인해 주세요.");
  }

  const memo = await prisma.studentMemo.findUnique({
    where: { id: memoId },
    include: { student: { select: { id: true, academyId: true } } },
  });

  if (!memo || memo.student.academyId !== user.academyId) {
    throw new Error("수정할 수 없는 메모입니다.");
  }

  await prisma.studentMemo.update({
    where: { id: memoId },
    data: { type, content, isImportant },
  });

  revalidatePath("/students");
  revalidatePath(`/students/${memo.studentId}`);
  revalidatePath("/memos");

  redirect(fallback);
}

export async function toggleStudentMemoImportant(formData: FormData) {
  const user = await requireUser();

  const memoId = text(formData, "memoId");
  const fallback = backPath(formData, "/students");

  if (!memoId) {
    throw new Error("고정할 메모를 확인해 주세요.");
  }

  const memo = await prisma.studentMemo.findUnique({
    where: { id: memoId },
    include: { student: { select: { id: true, academyId: true } } },
  });

  if (!memo || memo.student.academyId !== user.academyId) {
    throw new Error("수정할 수 없는 메모입니다.");
  }

  await prisma.studentMemo.update({
    where: { id: memoId },
    data: { isImportant: !memo.isImportant },
  });

  revalidatePath("/students");
  revalidatePath(`/students/${memo.studentId}`);
  revalidatePath("/memos");

  redirect(fallback);
}

export async function createCounselingRecord(formData: FormData) {
  const user = await requireUser();

  const studentId = text(formData, "studentId");
  const date = text(formData, "date");
  const title = text(formData, "title") || "상담";
  const content = text(formData, "content");
  const status = detailStatusValue(text(formData, "status"), "DONE");

  if (!studentId || !date || !content) {
    throw new Error("상담 날짜와 내용을 입력해 주세요.");
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, academyId: user.academyId },
    select: { id: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  await prisma.counselingRecord.create({
    data: {
      academyId: user.academyId,
      studentId,
      ownerId: user.id,
      date,
      title,
      content,
      status,
    },
  });

  await recordActivity({
    actor: user,
    action: "CREATE",
    entityType: "CounselingRecord",
    entityId: studentId,
    summary: `상담 기록 추가: ${title}`,
    metadata: { studentId, date, status },
  });

  revalidatePath(`/students/${studentId}`);
  revalidatePath("/students");
}

export async function createClinicRecord(formData: FormData) {
  const user = await requireUser();

  const studentId = text(formData, "studentId");
  const date = text(formData, "date");
  const title = text(formData, "title");
  const content = nullableText(formData, "content");
  const status = detailStatusValue(text(formData, "status"), "TODO");

  if (!studentId || !date || !title) {
    throw new Error("클리닉 날짜와 제목을 입력해 주세요.");
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, academyId: user.academyId },
    select: { id: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  await prisma.clinicRecord.create({
    data: {
      academyId: user.academyId,
      studentId,
      ownerId: user.id,
      date,
      title,
      content,
      status,
    },
  });

  await recordActivity({
    actor: user,
    action: "CREATE",
    entityType: "ClinicRecord",
    entityId: studentId,
    summary: `클리닉 기록 추가: ${title}`,
    metadata: { studentId, date, status },
  });

  revalidatePath(`/students/${studentId}`);
  revalidatePath("/students");
}

export async function updateCounselingRecord(formData: FormData) {
  const user = await requireUser();

  const recordId = text(formData, "recordId") || text(formData, "id");
  const studentId = text(formData, "studentId");
  const date = text(formData, "date");
  const title = text(formData, "title") || "상담";
  const content = text(formData, "content");
  const status = detailStatusValue(text(formData, "status"), "DONE");

  if (!recordId || !date || !content) {
    throw new Error("수정할 상담 날짜와 내용을 입력해 주세요.");
  }

  const record = await prisma.counselingRecord.findFirst({
    where: {
      id: recordId,
      academyId: user.academyId,
      ...(studentId ? { studentId } : {}),
    },
    select: { id: true, studentId: true },
  });

  if (!record) {
    throw new Error("상담 기록을 찾을 수 없습니다.");
  }

  await prisma.counselingRecord.update({
    where: { id: record.id },
    data: { date, title, content, status },
  });

  await recordActivity({
    actor: user,
    action: "UPDATE",
    entityType: "CounselingRecord",
    entityId: record.id,
    summary: `상담 기록 수정: ${title}`,
    metadata: { studentId: record.studentId, date, status },
  });

  revalidatePath(`/students/${record.studentId}`);
  revalidatePath("/students");
}

export async function deleteCounselingRecord(formData: FormData) {
  const user = await requireUser();

  const recordId = text(formData, "recordId") || text(formData, "id");
  const studentId = text(formData, "studentId");

  if (!recordId) {
    throw new Error("삭제할 상담 기록을 찾을 수 없습니다.");
  }

  const record = await prisma.counselingRecord.findFirst({
    where: {
      id: recordId,
      academyId: user.academyId,
      ...(studentId ? { studentId } : {}),
    },
    select: { id: true, studentId: true, date: true, status: true },
  });

  if (!record) {
    throw new Error("상담 기록을 찾을 수 없습니다.");
  }

  await prisma.counselingRecord.delete({ where: { id: record.id } });

  await recordActivity({
    actor: user,
    action: "DELETE",
    entityType: "CounselingRecord",
    entityId: record.id,
    summary: "상담 기록 삭제",
    metadata: { studentId: record.studentId, date: record.date, status: record.status },
  });

  revalidatePath(`/students/${record.studentId}`);
  revalidatePath("/students");
}

export async function updateClinicRecord(formData: FormData) {
  const user = await requireUser();

  const recordId = text(formData, "recordId") || text(formData, "id");
  const studentId = text(formData, "studentId");
  const date = text(formData, "date");
  const title = text(formData, "title");
  const content = nullableText(formData, "content");
  const status = detailStatusValue(text(formData, "status"), "TODO");

  if (!recordId || !date || !title) {
    throw new Error("수정할 클리닉 날짜와 제목을 입력해 주세요.");
  }

  const record = await prisma.clinicRecord.findFirst({
    where: {
      id: recordId,
      academyId: user.academyId,
      ...(studentId ? { studentId } : {}),
    },
    select: { id: true, studentId: true },
  });

  if (!record) {
    throw new Error("클리닉 기록을 찾을 수 없습니다.");
  }

  await prisma.clinicRecord.update({
    where: { id: record.id },
    data: { date, title, content, status },
  });

  await recordActivity({
    actor: user,
    action: "UPDATE",
    entityType: "ClinicRecord",
    entityId: record.id,
    summary: `클리닉 기록 수정: ${title}`,
    metadata: { studentId: record.studentId, date, status },
  });

  revalidatePath(`/students/${record.studentId}`);
  revalidatePath("/students");
}

export async function deleteClinicRecord(formData: FormData) {
  const user = await requireUser();

  const recordId = text(formData, "recordId") || text(formData, "id");
  const studentId = text(formData, "studentId");

  if (!recordId) {
    throw new Error("삭제할 클리닉 기록을 찾을 수 없습니다.");
  }

  const record = await prisma.clinicRecord.findFirst({
    where: {
      id: recordId,
      academyId: user.academyId,
      ...(studentId ? { studentId } : {}),
    },
    select: { id: true, studentId: true, date: true, status: true },
  });

  if (!record) {
    throw new Error("클리닉 기록을 찾을 수 없습니다.");
  }

  await prisma.clinicRecord.delete({ where: { id: record.id } });

  await recordActivity({
    actor: user,
    action: "DELETE",
    entityType: "ClinicRecord",
    entityId: record.id,
    summary: "클리닉 기록 삭제",
    metadata: { studentId: record.studentId, date: record.date, status: record.status },
  });

  revalidatePath(`/students/${record.studentId}`);
  revalidatePath("/students");
}

export async function createQuestionRecord(formData: FormData) {
  const user = await requireUser();

  const studentId = text(formData, "studentId");
  const date = text(formData, "date");
  const subject = nullableText(formData, "subject");
  const content = text(formData, "content");
  const answer = nullableText(formData, "answer");
  const status = detailStatusValue(text(formData, "status"), answer ? "ANSWERED" : "OPEN");

  if (!studentId || !date || !content) {
    throw new Error("질문 날짜와 내용을 입력해 주세요.");
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, academyId: user.academyId },
    select: { id: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  await prisma.questionRecord.create({
    data: {
      academyId: user.academyId,
      studentId,
      ownerId: user.id,
      date,
      subject,
      content,
      answer,
      status,
    },
  });

  await recordActivity({
    actor: user,
    action: "CREATE",
    entityType: "QuestionRecord",
    entityId: studentId,
    summary: `질문 기록 추가`,
    metadata: { studentId, date, subject, status },
  });

  revalidatePath(`/students/${studentId}`);
  revalidatePath("/students");
}

export async function updateQuestionRecord(formData: FormData) {
  const user = await requireUser();

  const recordId = text(formData, "recordId") || text(formData, "id");
  const studentId = text(formData, "studentId");
  const date = text(formData, "date");
  const content = text(formData, "content");
  const answer = nullableText(formData, "answer");
  const status = detailStatusValue(text(formData, "status"), answer ? "ANSWERED" : "OPEN");
  const subject = formData.has("subject") ? nullableText(formData, "subject") : undefined;

  if (!recordId || !date || !content) {
    throw new Error("수정할 질문 날짜와 내용을 입력해 주세요.");
  }

  const record = await prisma.questionRecord.findFirst({
    where: {
      id: recordId,
      academyId: user.academyId,
      ...(studentId ? { studentId } : {}),
    },
    select: { id: true, studentId: true },
  });

  if (!record) {
    throw new Error("질문 기록을 찾을 수 없습니다.");
  }

  await prisma.questionRecord.update({
    where: { id: record.id },
    data: {
      date,
      content,
      answer,
      status,
      ...(subject !== undefined ? { subject } : {}),
    },
  });

  await recordActivity({
    actor: user,
    action: "UPDATE",
    entityType: "QuestionRecord",
    entityId: record.id,
    summary: "질문 기록 수정",
    metadata: { studentId: record.studentId, date, status },
  });

  revalidatePath(`/students/${record.studentId}`);
  revalidatePath("/students");
}

export async function deleteQuestionRecord(formData: FormData) {
  const user = await requireUser();

  const recordId = text(formData, "recordId") || text(formData, "id");
  const studentId = text(formData, "studentId");

  if (!recordId) {
    throw new Error("삭제할 질문 기록을 찾을 수 없습니다.");
  }

  const record = await prisma.questionRecord.findFirst({
    where: {
      id: recordId,
      academyId: user.academyId,
      ...(studentId ? { studentId } : {}),
    },
    select: { id: true, studentId: true, date: true, status: true },
  });

  if (!record) {
    throw new Error("질문 기록을 찾을 수 없습니다.");
  }

  await prisma.questionRecord.delete({ where: { id: record.id } });

  await recordActivity({
    actor: user,
    action: "DELETE",
    entityType: "QuestionRecord",
    entityId: record.id,
    summary: "질문 기록 삭제",
    metadata: { studentId: record.studentId, date: record.date, status: record.status },
  });

  revalidatePath(`/students/${record.studentId}`);
  revalidatePath("/students");
}

export async function createSchoolScoreRecord(formData: FormData) {
  const user = await requireUser();

  const studentId = text(formData, "studentId");
  const term = text(formData, "term");
  const examType = text(formData, "examType");
  const subject = text(formData, "subject");
  const date = nullableText(formData, "date");
  const score = decimalValue(formData, "score");
  const grade = nullableText(formData, "grade");
  const memo = nullableText(formData, "memo");

  if (!studentId || !term || !examType || !subject) {
    throw new Error("학교 성적의 학기, 시험, 과목을 입력해 주세요.");
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, academyId: user.academyId },
    select: { id: true },
  });

  if (!student) {
    throw new Error("학생을 찾을 수 없습니다.");
  }

  await prisma.schoolScoreRecord.create({
    data: {
      academyId: user.academyId,
      studentId,
      term,
      examType,
      subject,
      date,
      score,
      grade,
      memo,
    },
  });

  await recordActivity({
    actor: user,
    action: "CREATE",
    entityType: "SchoolScoreRecord",
    entityId: studentId,
    summary: `학교 성적 추가: ${term} / ${examType} / ${subject}`,
    metadata: { studentId, date, score, grade },
  });

  revalidatePath(`/students/${studentId}`);
  revalidatePath("/students");
}

export async function deleteSchoolScoreRecord(formData: FormData) {
  const user = await requireUser();

  const recordId = text(formData, "recordId") || text(formData, "id");
  const studentId = text(formData, "studentId");

  if (!recordId) {
    throw new Error("삭제할 학교 성적을 찾을 수 없습니다.");
  }

  const record = await prisma.schoolScoreRecord.findFirst({
    where: {
      id: recordId,
      academyId: user.academyId,
      ...(studentId ? { studentId } : {}),
    },
    select: {
      id: true,
      studentId: true,
      term: true,
      examType: true,
      subject: true,
      score: true,
      grade: true,
    },
  });

  if (!record) {
    throw new Error("학교 성적 기록을 찾을 수 없습니다.");
  }

  await prisma.schoolScoreRecord.delete({ where: { id: record.id } });

  await recordActivity({
    actor: user,
    action: "DELETE",
    entityType: "SchoolScoreRecord",
    entityId: record.id,
    summary: `학교 성적 삭제: ${record.term} / ${record.examType} / ${record.subject}`,
    metadata: { studentId: record.studentId, score: record.score, grade: record.grade },
  });

  revalidatePath(`/students/${record.studentId}`);
  revalidatePath("/students");
}

export async function deleteMemo(formData: FormData) {
  const user = await requireUser();

  const memoId = text(formData, "memoId") || text(formData, "id");
  const fallback = backPath(formData, "/memos");

  if (!memoId) {
    throw new Error("삭제할 메모가 없습니다.");
  }

  const memo = await prisma.studentMemo.findUnique({
    where: { id: memoId },
    include: {
      student: {
        select: {
          id: true,
          academyId: true,
        },
      },
    },
  });

  if (!memo || memo.student.academyId !== user.academyId) {
    throw new Error("삭제할 수 없는 메모입니다.");
  }

  await prisma.studentMemo.delete({ where: { id: memoId } });

  await recordActivity({
    actor: user,
    action: "DELETE",
    entityType: "StudentMemo",
    entityId: memoId,
    summary: `학생 메모 삭제`,
    metadata: { studentId: memo.studentId },
  });

  revalidatePath("/students");
  revalidatePath(`/students/${memo.studentId}`);
  revalidatePath("/memos");

  redirect(fallback);
}
