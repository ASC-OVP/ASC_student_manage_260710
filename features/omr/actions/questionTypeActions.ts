"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { recordActivity } from "@/lib/activityLog";
import { requireUser } from "@/lib/auth";
import { canManageExamForUser, findExamForUser } from "@/features/omr/lib/omrPermissions";
import { cleanId, omrHref, safeReturnTo, text } from "@/features/omr/lib/omrForm";
import { getOmrTemplate } from "@/features/omr/lib/omrTemplates";
import {
  countOmrQuestionTypeSiblings,
  createOmrQuestionTypeRecord,
  deactivateOmrQuestionTypeTree,
  findExistingOmrQuestionType,
  findOmrQuestionDetailTypes,
  findOmrQuestionTypeByLevel,
  upsertExamQuestionTypeMeta,
} from "@/features/omr/lib/omrQuestionTypeData";

export async function createOmrQuestionTypeAction(formData: FormData) {
  const user = await requireUser();
  if (!(await canManageExamForUser(user))) return;

  const name = text(formData, "name").slice(0, 80);
  const level = Number(text(formData, "level"));
  const parentId = cleanId(text(formData, "parentId")) ?? null;
  const returnTo = safeReturnTo(text(formData, "returnTo")) ?? "/omr?typeManage=1";
  if (!name || !Number.isInteger(level) || level < 1 || level > 3) redirect(returnTo);

  if (level === 1 && parentId) redirect(returnTo);
  if (level > 1 && !parentId) redirect(returnTo);

  if (parentId) {
    const parent = await findOmrQuestionTypeByLevel(user.academyId, parentId, level - 1);
    if (!parent) redirect(returnTo);
  }

  const existing = await findExistingOmrQuestionType(user.academyId, parentId, level, name);
  if (!existing) {
    const siblingCount = await countOmrQuestionTypeSiblings(user.academyId, parentId, level);
    const created = await createOmrQuestionTypeRecord(user.academyId, parentId, level, name, siblingCount + 1);
    await recordActivity({
      actor: user,
      action: "CREATE",
      entityType: "OmrQuestionType",
      entityId: created.id,
      summary: `OMR 문항 유형 추가: ${name}`,
      metadata: { level, parentId },
    });
  }

  revalidatePath("/omr");
  redirect(returnTo);
}

export async function deleteOmrQuestionTypeAction(formData: FormData) {
  const user = await requireUser();
  if (!(await canManageExamForUser(user))) return;

  const typeId = cleanId(text(formData, "typeId"));
  const returnTo = safeReturnTo(text(formData, "returnTo")) ?? "/omr?typeManage=1";
  if (!typeId) redirect(returnTo);

  const deleted = await deactivateOmrQuestionTypeTree(user.academyId, typeId);
  if (deleted) {
    await recordActivity({
      actor: user,
      action: "DELETE",
      entityType: "OmrQuestionType",
      entityId: deleted.id,
      summary: `OMR 문항 유형 삭제: ${deleted.name}`,
      metadata: { level: deleted.level, deletedCount: deleted.count },
    });
  }

  revalidatePath("/omr");
  revalidatePath("/students");
  redirect(returnTo);
}

export async function saveExamQuestionTypesAction(formData: FormData) {
  const user = await requireUser();
  if (!(await canManageExamForUser(user))) return;

  const examId = text(formData, "examId");
  if (!examId) return;

  const exam = await findExamForUser(examId, user.academyId);
  if (!exam) return;

  const questions = getOmrTemplate(exam.templateType).questions.slice(0, exam.questionCount);
  const typeIds = questions
    .map((question) => cleanId(text(formData, `type-${question.no}`)) ?? null)
    .filter((typeId): typeId is string => Boolean(typeId));
  const uniqueTypeIds = [...new Set(typeIds)];
  const types = await findOmrQuestionDetailTypes(user.academyId, uniqueTypeIds);
  const typeById = new Map(types.map((type) => [type.id, type]));

  for (const question of questions) {
    const typeId = cleanId(text(formData, `type-${question.no}`));
    await upsertExamQuestionTypeMeta({
      examId: exam.id,
      questionNo: question.no,
      type: typeId ? typeById.get(typeId) ?? null : null,
    });
  }

  await recordActivity({
    actor: user,
    action: "UPDATE",
    entityType: "ExamQuestionMeta",
    entityId: exam.id,
    summary: `OMR 문항 유형 저장: ${exam.title}`,
    metadata: { examId: exam.id, questionCount: questions.length },
  });

  revalidatePath("/omr");
  revalidatePath("/students");
  redirect(omrHref(exam.id, { mode: "upload" }));
}
