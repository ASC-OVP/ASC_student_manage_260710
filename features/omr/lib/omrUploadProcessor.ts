import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { revalidatePath } from "next/cache";
import { recordActivity } from "@/lib/activityLog";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sanitizeFileName } from "@/features/omr/lib/omrFileStorage";
import { omrHref, optionalText, text } from "@/features/omr/lib/omrForm";
import { extractOmrPdfPages } from "@/features/omr/lib/omrPdfPages";
import { canManageExamForUser } from "@/features/omr/lib/omrPermissions";
import { recognizeOmrUploadInternal } from "@/features/omr/lib/omrRecognitionRunner";
import { isOmrAutoRecognizeEnabled, OMR_UPLOAD_STATUSES, PHONE_RECOGNIZE_STATUSES } from "@/features/omr/lib/omrStatus";
import { OMR_MAX_BATCH_BYTES, OMR_MAX_FILE_BYTES } from "@/features/omr/lib/omrUploadLimits";

type PreparedOmrUploadFile = {
  fileName: string;
  fileType: string;
  fileSize: number;
  filePath: string;
};

export async function processOmrUploadFormData(formData: FormData) {
  const user = await requireUser();
  if (!(await canManageExamForUser(user))) return null;

  const examId = text(formData, "examId");
  const files = formData
    .getAll("files")
    .concat(formData.getAll("file"))
    .filter((value): value is File => value instanceof File && value.size > 0);
  const memo = optionalText(formData, "memo");

  if (!examId || files.length === 0) return null;

  const exam = await prisma.exam.findFirst({
    where: { id: examId, academyId: user.academyId },
    include: { answerKeys: true },
  });

  if (!exam) return null;

  const totalUploadBytes = files
    .filter((file) => file.size <= OMR_MAX_FILE_BYTES)
    .reduce((sum, file) => sum + file.size, 0);

  if (totalUploadBytes > OMR_MAX_BATCH_BYTES) {
    return omrHref(exam.id, { mode: "upload", uploadError: "batch-too-large" });
  }

  const uploadDir = path.join(process.cwd(), "public", "uploads", "omr");
  await mkdir(uploadDir, { recursive: true });

  const createdUploadIds: string[] = [];
  let skippedLargeFiles = 0;

  for (const file of files) {
    if (file.size > OMR_MAX_FILE_BYTES) {
      skippedLargeFiles += 1;
      continue;
    }

    const storedFileName = sanitizeFileName(file.name || "omr-upload");
    const diskPath = path.join(uploadDir, storedFileName);
    const bytes = Buffer.from(await file.arrayBuffer());
    await writeFile(diskPath, bytes);
    const preparedFiles = await prepareOmrUploadFiles({
      originalFileName: file.name || storedFileName,
      originalFileType: file.type || "application/octet-stream",
      originalFileSize: file.size,
      storedFileName,
      diskPath,
      uploadDir,
    });

    for (const preparedFile of preparedFiles) {
      const upload = await prisma.omrUpload.create({
        data: {
          academyId: user.academyId,
          studentId: null,
          examId: exam.id,
          templateType: exam.templateType,
          fileName: preparedFile.fileName,
          fileType: preparedFile.fileType,
          fileSize: preparedFile.fileSize,
          filePath: preparedFile.filePath,
          memo,
          status: "UPLOADED",
        },
      });

      await prisma.$executeRaw`
        UPDATE "OmrUpload"
        SET "phoneLast8" = ${null},
            "phoneRecognizeStatus" = ${PHONE_RECOGNIZE_STATUSES.WAITING},
            "matchStatus" = ${OMR_UPLOAD_STATUSES.NEEDS_PHONE},
            "recognizeStatus" = ${OMR_UPLOAD_STATUSES.WAITING},
            "gradingStatus" = ${OMR_UPLOAD_STATUSES.WAITING}
        WHERE "id" = ${upload.id}
      `;

      createdUploadIds.push(upload.id);
    }
  }

  if (createdUploadIds.length === 0 && skippedLargeFiles > 0) {
    return omrHref(exam.id, { mode: "upload", uploadError: "file-too-large", skipped: skippedLargeFiles });
  }

  let recognizedCount = 0;
  let failedCount = 0;

  if (isOmrAutoRecognizeEnabled()) {
    for (const uploadId of createdUploadIds) {
      try {
        await recognizeOmrUploadInternal(uploadId, user.academyId);
        recognizedCount += 1;
      } catch (error) {
        failedCount += 1;
        console.error(`OMR upload auto-processing failed for upload ${uploadId}`, error);
        await prisma.omrUpload.update({ where: { id: uploadId }, data: { status: "MANUAL_REVIEW_READY" } });
        await prisma.$executeRaw`
          UPDATE "OmrUpload"
          SET "recognizeStatus" = ${OMR_UPLOAD_STATUSES.FAILED},
              "gradingStatus" = ${OMR_UPLOAD_STATUSES.REVIEW_NEEDED}
          WHERE "id" = ${uploadId}
        `;
      }
    }
  }

  await recordActivity({
    actor: user,
    action: "CREATE",
    entityType: "OmrUpload",
    entityId: createdUploadIds[0] ?? null,
    summary: `OMR 업로드: ${files.length}개`,
    metadata: { examId: exam.id, fileCount: files.length, createdUploadCount: createdUploadIds.length, recognizedCount, failedCount },
  });

  revalidatePath("/omr");
  return omrHref(exam.id, {
    mode: "results",
    uploadWarning: skippedLargeFiles > 0 ? "file-too-large" : null,
    skipped: skippedLargeFiles || null,
  });
}

async function prepareOmrUploadFiles({
  originalFileName,
  originalFileType,
  originalFileSize,
  storedFileName,
  diskPath,
  uploadDir,
}: {
  originalFileName: string;
  originalFileType: string;
  originalFileSize: number;
  storedFileName: string;
  diskPath: string;
  uploadDir: string;
}): Promise<PreparedOmrUploadFile[]> {
  const originalUpload: PreparedOmrUploadFile = {
    fileName: originalFileName,
    fileType: originalFileType,
    fileSize: originalFileSize,
    filePath: `/uploads/omr/${storedFileName}`,
  };

  if (!isPdfUpload(originalFileName, originalFileType)) {
    return [originalUpload];
  }

  try {
    const baseName = path.basename(storedFileName, path.extname(storedFileName));
    const pages = await extractOmrPdfPages(diskPath, uploadDir, baseName);
    if (pages.length === 0) return [originalUpload];

    await unlink(diskPath).catch(() => undefined);
    return pages.map((page) => ({
      fileName: pdfPageFileName(originalFileName, page.pageNumber, page.pageCount),
      fileType: page.fileType,
      fileSize: page.fileSize,
      filePath: `/uploads/omr/${path.basename(page.diskPath)}`,
    }));
  } catch (error) {
    console.warn(`Failed to split OMR PDF ${originalFileName}; using original file.`, error);
    return [originalUpload];
  }
}

function isPdfUpload(fileName: string, fileType: string) {
  return fileType === "application/pdf" || fileName.toLowerCase().endsWith(".pdf");
}

function pdfPageFileName(fileName: string, pageNumber: number, pageCount: number) {
  return `${fileName} (${pageNumber}/${pageCount})`;
}
