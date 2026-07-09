
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { recordActivity } from "@/lib/activityLog";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { omrHref, text } from "@/features/omr/lib/omrForm";
import { deleteStoredOmrFile } from "@/features/omr/lib/omrFileStorage";
import { canManageExamForUser } from "@/features/omr/lib/omrPermissions";
import { OMR_UPLOAD_STATUSES } from "@/features/omr/lib/omrStatus";
import { processOmrUploadFormData } from "@/features/omr/lib/omrUploadProcessor";

export async function uploadOmrAction(formData: FormData) {
  const nextPath = await processOmrUploadFormData(formData);
  if (nextPath) redirect(nextPath);
}

export async function deleteOmrUploadAction(formData: FormData) {
  const user = await requireUser();
  if (!(await canManageExamForUser(user))) return;
  const uploadId = text(formData, "uploadId");
  const examId = text(formData, "examId");

  if (!uploadId) return;

  const upload = await prisma.omrUpload.findFirst({
    where: { id: uploadId, academyId: user.academyId },
    select: {
      id: true,
      examId: true,
      fileName: true,
      filePath: true,
      previewImagePath: true,
    },
  });

  if (!upload) return;

  await prisma.omrUpload.delete({ where: { id: upload.id } });
  await Promise.all([deleteStoredOmrFile(upload.filePath), deleteStoredOmrFile(upload.previewImagePath)]);

  await recordActivity({
    actor: user,
    action: "DELETE",
    entityType: "OmrUpload",
    entityId: upload.id,
    summary: `OMR 업로드 삭제: ${upload.fileName}`,
  });

  const nextExamId = upload.examId ?? examId;
  revalidatePath("/omr");
  redirect(nextExamId ? omrHref(nextExamId, { mode: "results" }) : "/omr");
}

type DeletableOmrUpload = {
  id: string;
  examId: string | null;
  fileName: string;
  filePath: string | null;
  previewImagePath: string | null;
};

async function deleteOmrUploadRecords(academyId: string, uploads: DeletableOmrUpload[]) {
  if (uploads.length === 0) return 0;

  const uploadIds = uploads.map((upload) => upload.id);
  const result = await prisma.omrUpload.deleteMany({
    where: {
      academyId,
      id: { in: uploadIds },
    },
  });

  await Promise.all(
    uploads.flatMap((upload) => [
      deleteStoredOmrFile(upload.filePath),
      deleteStoredOmrFile(upload.previewImagePath),
    ])
  );

  return result.count;
}

export async function deleteSelectedOmrUploadsAction(formData: FormData) {
  const user = await requireUser();
  if (!(await canManageExamForUser(user))) return;

  const examId = text(formData, "examId");
  const uploadIds = formData.getAll("uploadIds").map((value) => String(value)).filter(Boolean);

  if (uploadIds.length === 0) {
    redirect(examId ? omrHref(examId, { mode: "results" }) : "/omr");
  }

  const uploads = await prisma.omrUpload.findMany({
    where: {
      academyId: user.academyId,
      id: { in: uploadIds },
      ...(examId ? { examId } : {}),
    },
    select: {
      id: true,
      examId: true,
      fileName: true,
      filePath: true,
      previewImagePath: true,
    },
  });

  const deletedCount = await deleteOmrUploadRecords(user.academyId, uploads);

  await recordActivity({
    actor: user,
    action: "DELETE",
    entityType: "OmrUpload",
    entityId: uploads[0]?.id ?? null,
    summary: `OMR 업로드 선택 삭제: ${deletedCount}개`,
    metadata: { examId: examId || null, uploadIds: uploads.map((upload) => upload.id), deletedCount },
  });

  revalidatePath("/omr");
  redirect(examId ? omrHref(examId, { mode: "results" }) : "/omr");
}

export async function deleteDuplicateOmrUploadsAction(formData: FormData) {
  const user = await requireUser();
  if (!(await canManageExamForUser(user))) return;

  const examId = text(formData, "examId");
  if (!examId) return;

  const uploads = await prisma.omrUpload.findMany({
    where: {
      academyId: user.academyId,
      examId,
      studentId: { not: null },
    },
    select: {
      id: true,
      examId: true,
      studentId: true,
      fileName: true,
      filePath: true,
      previewImagePath: true,
      recognizeStatus: true,
      gradingStatus: true,
      createdAt: true,
      _count: { select: { results: true } },
    },
  });

  const uploadsByStudentId = new Map<string, typeof uploads>();
  for (const upload of uploads) {
    if (!upload.studentId) continue;
    const group = uploadsByStudentId.get(upload.studentId) ?? [];
    group.push(upload);
    uploadsByStudentId.set(upload.studentId, group);
  }

  const deleteTargets: DeletableOmrUpload[] = [];
  for (const group of uploadsByStudentId.values()) {
    if (group.length <= 1) continue;
    const [keep, ...duplicates] = [...group].sort(compareDuplicateKeepPriority);
    void keep;
    deleteTargets.push(...duplicates);
  }

  const deletedCount = await deleteOmrUploadRecords(user.academyId, deleteTargets);

  await recordActivity({
    actor: user,
    action: "DELETE",
    entityType: "OmrUpload",
    entityId: deleteTargets[0]?.id ?? null,
    summary: `OMR 중복 매칭 업로드 정리: ${deletedCount}개`,
    metadata: { examId, uploadIds: deleteTargets.map((upload) => upload.id), deletedCount },
  });

  revalidatePath("/omr");
  redirect(omrHref(examId, { mode: "results" }));
}

function compareDuplicateKeepPriority(
  a: { createdAt: Date; recognizeStatus: string; gradingStatus: string; _count: { results: number } },
  b: { createdAt: Date; recognizeStatus: string; gradingStatus: string; _count: { results: number } }
) {
  const priority = (upload: typeof a) =>
    (upload._count.results > 0 ? 100 : 0) +
    (upload.gradingStatus === OMR_UPLOAD_STATUSES.GRADED ? 20 : 0) +
    (upload.recognizeStatus === OMR_UPLOAD_STATUSES.RECOGNIZED ? 10 : 0) -
    upload.createdAt.getTime() / 1_000_000_000_000;

  return priority(b) - priority(a);
}
