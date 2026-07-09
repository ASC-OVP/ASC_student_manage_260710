export const DUPLICATE_STUDENT_MATCH_STATUS = "DUPLICATE_STUDENT_MATCH";

type UploadMatchLike = {
  studentId: string | null;
  matchStatus?: string | null;
};

export function duplicateMatchedStudentIdsForUploads(uploads: Array<Pick<UploadMatchLike, "studentId">>) {
  const counts = new Map<string, number>();

  for (const upload of uploads) {
    if (!upload.studentId) continue;
    counts.set(upload.studentId, (counts.get(upload.studentId) ?? 0) + 1);
  }

  return new Set(Array.from(counts.entries()).filter(([, count]) => count > 1).map(([studentId]) => studentId));
}

export function hasDuplicateStudentMatch(upload: Pick<UploadMatchLike, "studentId">, duplicateStudentIds: Set<string>) {
  return Boolean(upload.studentId && duplicateStudentIds.has(upload.studentId));
}

export function effectiveUploadMatchStatus(upload: UploadMatchLike, duplicateStudentIds: Set<string>) {
  return hasDuplicateStudentMatch(upload, duplicateStudentIds) ? DUPLICATE_STUDENT_MATCH_STATUS : upload.matchStatus;
}
