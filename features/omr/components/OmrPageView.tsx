import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { ButtonLink, Notice, PageHeader, ServerPagination } from "@/components/ui";
import { Icon } from "@/components/ui/Icon";
import OmrBulkSubmitButton from "@/features/omr/components/OmrBulkSubmitButton";
import OmrCloseButton from "@/features/omr/components/OmrCloseButton";
import OmrExamDeleteButton from "@/features/omr/components/OmrExamDeleteButton";
import OmrExamTableRow from "@/features/omr/components/OmrExamTableRow";
import OmrMultiUploadForm from "@/features/omr/components/OmrMultiUploadForm";
import OmrQuestionTypeAssignmentPanel from "@/features/omr/components/OmrQuestionTypeAssignmentPanel";
import type { OmrQuestionTypeOption } from "@/features/omr/components/OmrQuestionTypePicker";
import OmrReviewPreview from "@/features/omr/components/OmrReviewPreview";
import OmrUploadDeleteButton from "@/features/omr/components/OmrUploadDeleteButton";
import { requireUser } from "@/lib/auth";
import { withJosa } from "@/lib/koreanParticles";
import { ClassTestType, ExamResultStatus, OmrAnswerStatus, OmrTemplateType } from "@prisma/client";
import { getOmrTemplate, omrTemplateList, type OmrTemplateQuestion } from "@/features/omr/lib/omrTemplates";
import { OMR_MAX_BATCH_LABEL, OMR_MAX_FILE_LABEL } from "@/features/omr/lib/omrUploadLimits";
import { prisma } from "@/lib/prisma";
import { surfaceBorder } from "@/lib/styles";
import { createExamAction, deleteExamAction, saveAnswerKeyAction } from "@/features/omr/actions/examActions";
import { deleteDuplicateOmrUploadsAction, deleteOmrUploadAction, deleteSelectedOmrUploadsAction } from "@/features/omr/actions/uploadActions";
import { applyOmrResultsToStudentScoresAction, gradeOmrAction, gradeSelectedOmrUploadsAction } from "@/features/omr/actions/gradingActions";
import { recognizeSelectedOmrUploadsAction } from "@/features/omr/actions/recognizeActions";
import { saveOmrCorrectionsAction } from "@/features/omr/actions/correctionActions";
import { updateOmrUploadMatchAction, updateOmrUploadSetupAction } from "@/features/omr/actions/matchActions";
import { createOmrQuestionTypeAction, deleteOmrQuestionTypeAction } from "@/features/omr/actions/questionTypeActions";
import { omrHref } from "@/features/omr/lib/omrForm";
import { canManageExamForUser } from "@/features/omr/lib/omrPermissions";
import { DUPLICATE_STUDENT_MATCH_STATUS, duplicateMatchedStudentIdsForUploads, effectiveUploadMatchStatus, hasDuplicateStudentMatch } from "@/features/omr/lib/omrDuplicateMatches";
import { findActiveOmrQuestionTypes } from "@/features/omr/lib/omrQuestionTypeData";
import { DEFAULT_MAX_GENERATED_LESSONS, generatedLessonDates } from "@/features/classes/lib/lessonScheduleCore";

type Props = {
  searchParams: Promise<{
    examId?: string;
    previewExamId?: string;
    uploadId?: string;
    mode?: string;
    new?: string;
    q?: string;
    date?: string;
    classGroupId?: string;
    classTestId?: string;
    targetLessonId?: string;
    templateType?: string;
    status?: string;
    page?: string;
    pageSize?: string;
    uploadError?: string;
    uploadWarning?: string;
    skipped?: string;
    applyError?: string;
    overwrite?: string;
    applied?: string;
    typeManage?: string;
    typeRootId?: string;
    typeMiddleId?: string;
  }>;
  detailExamId?: string;
  detailOnly?: boolean;
};
type OmrSearchParams = Awaited<Props["searchParams"]>;

const answerStatusOptions = [
  [OmrAnswerStatus.MANUAL, "수동 입력"],
  [OmrAnswerStatus.RECOGNIZED, "자동 인식"],
  [OmrAnswerStatus.BLANK, "미응답"],
  [OmrAnswerStatus.MULTIPLE, "중복 마킹"],
  [OmrAnswerStatus.REVIEW_NEEDED, "검수 필요"],
] as const;

type StudentOption = { id: string; name: string; schoolName: string | null; grade: string | null; phone: string | null; parentPhone: string | null };
type StudentBrief = { id: string; name: string; schoolName: string | null; grade: string | null };
type ClassLessonLite = { id: string; position: number; title: string; lessonDate: string | null };
type ClassTestLite = {
  id: string;
  name: string;
  type: ClassTestType;
  subject: string | null;
  totalScore: number | null;
  questionCount: number | null;
  classLessonId: string | null;
  lessonPosition: number | null;
  templateType: OmrTemplateType;
  exams: Array<{ id: string; classLessonId: string | null; lessonPosition: number | null; title: string; examDate: string | null }>;
};
type ClassGroupLite = { id: string; name: string; subject: string | null; grade: string | null; startDate: string | null; endDate: string | null; daysOfWeek: string | null; startTime: string | null; endTime: string | null; schedule: string | null };
type OmrClassGroupOption = ClassGroupLite & { lessons: ClassLessonLite[]; classTests: ClassTestLite[] };
type AnswerKeyLite = { questionNo: number; answer: string; score: number };
type RecognizedAnswerLite = {
  questionNo: number;
  recognizedAnswer: string | null;
  correctedAnswer: string | null;
  finalAnswer?: string | null;
  status: OmrAnswerStatus;
  confidence: number | null;
};
type ResultItemLite = { questionNo: number; status: ExamResultStatus; studentAnswer: string | null; correctAnswer: string | null; score: number };
type ResultSummary = {
  totalScore: number;
  maxScore: number;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  reviewNeededCount: number;
};
type ResultWithItems = ResultSummary & { items: ResultItemLite[] };
type QuestionMetaLite = { questionNo: number; typeId: string | null; primaryType: string | null; secondaryType: string | null; detailType: string | null };
type QuestionMetaRow = QuestionMetaLite & { examId: string };
type ExamUploadLite = {
  id: string;
  studentId: string | null;
  examId: string | null;
  templateType: OmrTemplateType;
  phoneLast8: string | null;
  phoneRecognizeStatus: string;
  matchStatus: string;
  recognizeStatus: string;
  gradingStatus: string;
  fileName: string;
  fileType: string | null;
  fileSize: number;
  filePath: string | null;
  previewImagePath: string | null;
  createdAt: Date;
  student: StudentBrief | null;
  recognizedAnswers: Array<{ status: OmrAnswerStatus }>;
  results: ResultWithItems[];
};
type ExamWithUploads = {
  id: string;
  classGroupId: string | null;
  classTestId: string | null;
  classLessonId: string | null;
  lessonPosition: number | null;
  totalScore: number | null;
  title: string;
  subject: string | null;
  classTest: { id: string; name: string; type: ClassTestType; totalScore: number | null; questionCount: number | null } | null;
  classLesson: { id: string; position: number; title: string; lessonDate: string | null } | null;
  examDate: string | null;
  templateType: OmrTemplateType;
  questionCount: number;
  createdAt: Date;
  answerKeys: AnswerKeyLite[];
  questionMetas: QuestionMetaLite[];
  uploads: ExamUploadLite[];
  results: ResultSummary[];
  testScores: Array<{ id: string }>;
};
type SelectedUpload = Omit<ExamUploadLite, "student" | "recognizedAnswers" | "results"> & {
  student: StudentOption | null;
  exam: ({ answerKeys: AnswerKeyLite[] } & { id: string; title: string; templateType: OmrTemplateType; questionCount: number }) | null;
  recognizedAnswers: RecognizedAnswerLite[];
  results: ResultWithItems[];
};

export const dynamic = "force-dynamic";

function legacyOmrDetailHref(examId: string, searchParams: OmrSearchParams) {
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(searchParams)) {
    if (!value || key === "examId" || key === "uploadId") continue;
    params[key] = value;
  }
  return omrHref(examId, params);
}

function omrPreviewHref(examId: string, params?: Record<string, string | number | null | undefined>) {
  const searchParams = new URLSearchParams({ previewExamId: examId });
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== null && value !== undefined && value !== "") {
      searchParams.set(key, String(value));
    }
  }
  return "/omr?" + searchParams.toString();
}

function omrListHref(params: {
  q: string;
  date: string;
  classGroupId: string;
  templateType: string;
  status: string;
  pageSize: number;
  page: number;
}) {
  const searchParams = new URLSearchParams();
  if (params.q) searchParams.set("q", params.q);
  if (params.date) searchParams.set("date", params.date);
  if (params.classGroupId) searchParams.set("classGroupId", params.classGroupId);
  if (params.templateType) searchParams.set("templateType", params.templateType);
  if (params.status) searchParams.set("status", params.status);
  if (params.pageSize !== 15) searchParams.set("pageSize", String(params.pageSize));
  if (params.page > 1) searchParams.set("page", String(params.page));
  const query = searchParams.toString();
  return query ? `/omr?${query}` : "/omr";
}

function clampPage(value: number, pageCount: number) {
  if (!Number.isFinite(value)) return 1;
  return Math.min(pageCount, Math.max(1, Math.floor(value)));
}

function clampPaginationSize(value: number) {
  if (!Number.isFinite(value)) return 15;
  return Math.min(50, Math.max(10, Math.floor(value)));
}

export default async function OmrPage({ searchParams, detailExamId, detailOnly = false }: Props) {
  const user = await requireUser();
  const sp = await searchParams;
  if (sp.uploadId) redirect(`/omr/uploads/${sp.uploadId}`);
  if (!detailOnly && sp.examId) redirect(legacyOmrDetailHref(sp.examId, sp));

  const canManageExam = await canManageExamForUser(user);
  const q = sp.q?.trim() ?? "";
  const dateFilter = sp.date ?? "";
  const classGroupFilter = sp.classGroupId ?? "";
  const classTestFilter = sp.classTestId ?? "";
  const targetLessonFilter = sp.targetLessonId ?? "";
  const templateFilter = sp.templateType ?? "";
  const statusFilter = sp.status ?? "";
  const pageSize = clampPaginationSize(Number(sp.pageSize || 15));
  const uploadNotice = uploadNoticeMessage(sp.uploadError, sp.uploadWarning, sp.skipped);
  const selectedExamId = detailExamId ?? sp.previewExamId ?? sp.examId;
  const selectedMode = sp.mode ?? (selectedExamId ? "results" : "");
  const showNewSheet = sp.new === "1";

  const [examRows, students, classGroups, questionTypes] = await Promise.all([
    prisma.exam.findMany({
      where: { academyId: user.academyId, ...(classGroupFilter ? { classGroupId: classGroupFilter } : {}) },
      orderBy: [{ createdAt: "desc" }],
      include: {
        answerKeys: true,
        uploads: {
          include: {
            student: { select: { id: true, name: true, schoolName: true, grade: true } },
            recognizedAnswers: { select: { status: true } },
            results: { orderBy: { createdAt: "desc" }, take: 1, include: { items: { orderBy: { questionNo: "asc" } } } },
          },
          orderBy: { createdAt: "desc" },
        },
        results: { orderBy: { createdAt: "desc" } },
        testScores: { select: { id: true } },
        classTest: { select: { id: true, name: true, type: true, totalScore: true, questionCount: true } },
        classLesson: { select: { id: true, position: true, title: true, lessonDate: true } },
      },
    }),
    prisma.student.findMany({
      where: { academyId: user.academyId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, schoolName: true, grade: true, phone: true, parentPhone: true },
    }),
    prisma.classGroup.findMany({
      where: { academyId: user.academyId },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        subject: true,
        grade: true,
        startDate: true,
        endDate: true,
        daysOfWeek: true,
        startTime: true,
        endTime: true,
        schedule: true,
        lessons: { orderBy: { position: "asc" }, select: { id: true, position: true, title: true, lessonDate: true } },
        classTests: {
          where: { active: true },
          orderBy: [{ type: "asc" }, { createdAt: "desc" }],
          select: {
            id: true,
            name: true,
            type: true,
            subject: true,
            totalScore: true,
            questionCount: true,
            classLessonId: true,
            lessonPosition: true,
            templateType: true,
            exams: { orderBy: [{ lessonPosition: "asc" }, { createdAt: "desc" }], select: { id: true, classLessonId: true, lessonPosition: true, title: true, examDate: true } },
          },
        },
      },
    }),
    findActiveOmrQuestionTypes(user.academyId),
  ]);

  const questionMetaRows = (
    await Promise.all(
      examRows.map((exam) =>
        prisma.$queryRaw<QuestionMetaRow[]>`
          SELECT "examId", "questionNo", "typeId", "primaryType", "secondaryType", "detailType"
          FROM "ExamQuestionMeta"
          WHERE "examId" = ${exam.id}
          ORDER BY "questionNo" ASC
        `
      )
    )
  ).flat();
  const questionMetasByExamId = new Map<string, QuestionMetaLite[]>();
  for (const meta of questionMetaRows) {
    const list = questionMetasByExamId.get(meta.examId) ?? [];
    list.push({
      questionNo: meta.questionNo,
      typeId: meta.typeId,
      primaryType: meta.primaryType,
      secondaryType: meta.secondaryType,
      detailType: meta.detailType,
    });
    questionMetasByExamId.set(meta.examId, list);
  }
  const exams = examRows.map((exam) => ({
    ...exam,
    questionMetas: questionMetasByExamId.get(exam.id) ?? [],
  }));

  const typedClassGroups = classGroups as OmrClassGroupOption[];
  const classGroupById: Map<string, ClassGroupLite> = new Map(typedClassGroups.map((classGroup) => [classGroup.id, classGroup]));
  const newSheetClassGroup = showNewSheet && classGroupFilter ? typedClassGroups.find((classGroup) => classGroup.id === classGroupFilter) ?? null : null;
  const newSheetClassTest = newSheetClassGroup && classTestFilter ? newSheetClassGroup.classTests.find((test) => test.id === classTestFilter) ?? null : null;
  const newSheetLessonOptions = newSheetClassGroup ? omrLessonsForClassGroup(newSheetClassGroup) : [];
  const newSheetTargetLesson = targetLessonFilter ? newSheetLessonOptions.find((lesson) => omrLessonFormValue(lesson) === targetLessonFilter || lesson.id === targetLessonFilter) ?? null : null;
  const filteredRecords = exams
    .map((exam) => makeExamRecord(exam, classGroupById))
    .filter((record) =>
      !q ||
      record.title.toLowerCase().includes(q.toLowerCase()) ||
      record.subject.toLowerCase().includes(q.toLowerCase()) ||
      record.classGroupName.toLowerCase().includes(q.toLowerCase())
    )
    .filter((record) => !dateFilter || record.examDate === dateFilter)
    .filter((record) => !templateFilter || record.templateType === templateFilter)
    .filter((record) => !statusFilter || record.status === statusFilter);
  const recordPageCount = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const recordPage = clampPage(Number(sp.page || 1), recordPageCount);
  const records = filteredRecords.slice((recordPage - 1) * pageSize, recordPage * pageSize);

  const selectedExam = selectedExamId ? exams.find((exam) => exam.id === selectedExamId) ?? null : null;
  const selectedRecord = selectedExam ? makeExamRecord(selectedExam, classGroupById) : null;
  const selectedUpload = sp.uploadId
    ? await prisma.omrUpload.findFirst({
        where: { id: sp.uploadId, academyId: user.academyId },
        include: {
          student: true,
          exam: { include: { answerKeys: true } },
          recognizedAnswers: { orderBy: { questionNo: "asc" } },
          results: { orderBy: { createdAt: "desc" }, take: 1, include: { items: { orderBy: { questionNo: "asc" } } } },
        },
      })
    : null;

  const selectedTemplate = getOmrTemplate(selectedUpload?.templateType ?? selectedExam?.templateType ?? OmrTemplateType.OTHER);
  const selectedAnswerKeys = selectedUpload?.exam?.answerKeys ?? selectedExam?.answerKeys ?? [];
  const keyByNo = new Map(selectedAnswerKeys.map((key) => [key.questionNo, key]));
  const questionMetaByNo = new Map(selectedExam?.questionMetas.map((meta) => [meta.questionNo, meta]) ?? []);
  const recognizedByNo = new Map(selectedUpload?.recognizedAnswers.map((answer) => [answer.questionNo, answer]) ?? []);
  const latestResult = selectedUpload?.results[0] ?? null;
  const resultItemByNo = new Map(latestResult?.items.map((item) => [item.questionNo, item]) ?? []);
  const closeUploadHref = selectedUpload?.examId ? omrHref(selectedUpload.examId, { mode: "results" }) : "/omr";

  return (
    <main style={page}>
      <section style={container}>
        <div style={topBar}>
          <PageHeader
            eyebrow="OMR 검사"
            title={detailOnly ? selectedExam?.title ?? "OMR 검사 상세" : "OMR 검사 기록"}
            description={
              detailOnly
                ? selectedRecord
                  ? `${selectedRecord.classGroupName || "반 미지정"} / ${selectedExam?.subject || "과목 미지정"} / ${selectedExam?.examDate ? formatDate(selectedExam.examDate) : "날짜 미지정"}`
                  : "검사 정보를 확인할 수 없습니다."
                : "검사를 만들고 정답, 업로드, 채점, 성적 적용을 한 화면 흐름으로 처리합니다."
            }
            actions={
              <div style={inlineForm}>
                {detailOnly ? <ButtonLink href="/omr" variant="secondary" size="sm">목록</ButtonLink> : <ButtonLink href="/omr?typeManage=1" size="sm">유형관리</ButtonLink>}
                {detailOnly && selectedExam ? <ButtonLink href={omrHref(selectedExam.id, { mode: "answers" })} size="sm">정답</ButtonLink> : null}
                {detailOnly && selectedExam ? <ButtonLink href={omrHref(selectedExam.id, { mode: "types" })} size="sm">유형</ButtonLink> : null}
                {detailOnly && selectedExam ? <ButtonLink href={omrHref(selectedExam.id, { mode: "upload" })} size="sm">업로드</ButtonLink> : null}
                {!detailOnly ? <ButtonLink href={classGroupFilter ? `/omr?new=1&classGroupId=${encodeURIComponent(classGroupFilter)}` : "/omr?new=1"} size="sm">OMR 검사 생성</ButtonLink> : null}
              </div>
            }
          />
        </div>

        {uploadNotice && <Notice tone={uploadNotice.tone === "error" ? "danger" : "warning"}>{uploadNotice.message}</Notice>}

        {!detailOnly && (
          <>
            <OmrWorkflow
              exam={selectedExam}
              record={selectedRecord}
              selectedMode={selectedMode}
              showNewSheet={showNewSheet}
              uploadNotice={uploadNotice}
              canManageExam={canManageExam}
            />

            <form className="asc-filter-bar" style={filterBar}>
          <input name="q" defaultValue={q} placeholder="검사명 또는 과목 검색" style={filterInput} />
          <input name="date" type="date" defaultValue={dateFilter} style={filterInput} />
          <select name="classGroupId" defaultValue={classGroupFilter} style={filterSelect}>
            <option value="">전체 반</option>
            {typedClassGroups.map((classGroup) => (
              <option key={classGroup.id} value={classGroup.id}>
                {classGroup.name}{classGroup.grade ? ` / ${classGroup.grade}` : ""}
              </option>
            ))}
          </select>
          <select name="templateType" defaultValue={templateFilter} style={filterSelect}>
            <option value="">전체 템플릿</option>
            {omrTemplateList.map((template) => (
              <option key={template.type} value={template.type}>{template.label}</option>
            ))}
          </select>
          <select name="status" defaultValue={statusFilter} style={filterSelect}>
            <option value="">전체 상태</option>
            <option value="WAITING">대기</option>
            <option value="NEEDS_MATCH">매칭 필요</option>
            <option value="REVIEW_NEEDED">검수 필요</option>
            <option value="GRADED">채점 완료</option>
            <option value="REGISTERED">등록 완료</option>
            <option value="FAILED">실패</option>
          </select>
          <select name="pageSize" defaultValue={String(pageSize)} style={filterSelect}>
            <option value="15">15개</option>
            <option value="10">10개</option>
            <option value="20">20개</option>
            <option value="50">50개</option>
          </select>
          <button style={smallButton}>적용</button>
          <Link href="/omr" style={lightButton}>초기화</Link>
            </form>

            <section style={card}>
          <div style={sectionHead}>
            <h2 style={sectionTitle}>검사 목록</h2>
            <span style={muted}>{filteredRecords.length}건</span>
          </div>
          <div style={tableWrap}>
            <table style={table}>
              <thead>
                <tr>
                  <Th>검사명 / 시험</Th>
                  <Th>반</Th>
                  <Th>과목</Th>
                  <Th>날짜</Th>
                  <Th>상태</Th>
                  <Th>파일</Th>
                  <Th>매칭</Th>
                  <Th>인식</Th>
                  <Th>검수</Th>
                  <Th>평균</Th>
                  <Th>최고</Th>
                  <Th>등록</Th>
                  <Th>관리</Th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <OmrExamTableRow
                    key={record.id}
                    href={omrHref(record.id)}
                    previewHref={omrPreviewHref(record.id, {
                      q,
                      date: dateFilter,
                      classGroupId: classGroupFilter,
                      templateType: templateFilter,
                      status: statusFilter,
                      pageSize,
                      page: recordPage,
                    })}
                    selected={selectedExam?.id === record.id}
                  >
                    <Td>
                      <b>{record.title}</b>
                      <div style={subText}>{templateLabel(record.templateType)} / {record.questionCount}문항</div>
                    </Td>
                    <Td>{record.classGroupName || "-"}</Td>
                    <Td>{record.subject || "-"}</Td>
                    <Td>
                      {record.examDate ? formatDate(record.examDate) : "-"}
                      <div style={subText}>생성 {formatDate(record.createdAt)}</div>
                    </Td>
                    <Td><StatusBadge tone={recordTone(record.status)}>{recordStatusText(record.status)}</StatusBadge></Td>
                    <Td>{record.totalFiles}</Td>
                    <Td>{record.matchedCount}/{record.totalFiles}</Td>
                    <Td>{record.recognizedCount}/{record.totalFiles}</Td>
                    <Td>{record.reviewNeededCount}</Td>
                    <Td>{record.averageScore === null ? "-" : `${record.averageScore}`}</Td>
                    <Td>{record.highScore === null ? "-" : `${record.highScore}`}</Td>
                    <Td>{record.registeredCount}</Td>
                    <Td>
                      <div style={actionLinks}>
                        <Link href={omrHref(record.id, { mode: "answers" })} style={resultButton}>정답</Link>
                        <Link href={omrHref(record.id, { mode: "types" })} style={resultButton}>유형</Link>
                        <Link href={omrHref(record.id, { mode: "upload" })} style={resultButton}>업로드</Link>
                        <Link href={omrHref(record.id)} style={resultButton}>상세</Link>
                        {record.firstReviewUploadId && (
                          <Link href={`/omr/uploads/${record.firstReviewUploadId}`} style={resultButton}>답안 확인</Link>
                        )}
                        <form action={deleteExamAction} style={inlineDeleteForm}>
                          <input type="hidden" name="examId" value={record.id} />
                          <OmrExamDeleteButton examTitle={record.title} totalFiles={record.totalFiles} />
                        </form>
                      </div>
                    </Td>
                  </OmrExamTableRow>
                ))}
                {records.length === 0 && (
                  <tr>
                    <td colSpan={13} style={emptyCell}>아직 OMR 검사 기록이 없습니다.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {recordPageCount > 1 && (
            <div style={listPaginationWrap}>
              <span style={pageCountText}>
                {filteredRecords.length}개 중 {(recordPage - 1) * pageSize + 1}-{Math.min(recordPage * pageSize, filteredRecords.length)}개
              </span>
              <ServerPagination
                page={recordPage}
                pageCount={recordPageCount}
                label="OMR 검사목록 페이지"
                hrefForPage={(page) =>
                  omrListHref({
                    q,
                    date: dateFilter,
                    classGroupId: classGroupFilter,
                    templateType: templateFilter,
                    status: statusFilter,
                    pageSize,
                    page,
                  })
                }
              />
            </div>
          )}
            </section>
          </>
        )}

        {detailOnly && selectedExam && selectedRecord && (
          <ExamDetail
            exam={selectedExam}
            record={selectedRecord}
            students={students}
            applyError={sp.applyError ?? ""}
            overwriteCount={Number(sp.overwrite || 0) || 0}
            appliedCount={Number(sp.applied || 0) || 0}
          />
        )}
        {detailOnly && !selectedExam && (
          <Notice tone="warning">검사 정보를 찾을 수 없습니다. 목록에서 다시 선택해 주세요.</Notice>
        )}
      </section>

      {showNewSheet && (
        <NewOmrExamSheet classGroups={typedClassGroups} selectedClassGroup={newSheetClassGroup} selectedClassTest={newSheetClassTest} selectedLesson={newSheetTargetLesson} canManageExam={canManageExam} />
      )}

      {selectedExam && selectedMode === "answers" && (
        <RightSheet title="정답 입력" closeHref={detailOnly ? omrHref(selectedExam.id) : "/omr"} wide>
          <section style={sheetSection}>
            <div style={sectionHead}>
              <div>
                <h3 style={sheetTitle}>{selectedExam.title}</h3>
                <p style={muted}>{selectedRecord?.classGroupName || "반 미지정"} / {selectedExam.subject || selectedTemplate.subject} / {selectedExam.questionCount}문항</p>
              </div>
              <StatusBadge tone={selectedExam.answerKeys.length > 0 ? "green" : "yellow"}>
                {selectedExam.answerKeys.length > 0 ? "정답 입력됨" : "정답 필요"}
              </StatusBadge>
            </div>
            <form action={saveAnswerKeyAction} style={stack}>
              <input type="hidden" name="examId" value={selectedExam.id} />
              <AnswerKeyGrid questions={selectedTemplate.questions.slice(0, selectedExam.questionCount)} keyByNo={keyByNo} />
              <button style={primaryButton} disabled={!canManageExam}>정답 저장</button>
            </form>
          </section>
        </RightSheet>
      )}

      {selectedExam && selectedMode === "types" && (
        <RightSheet title="문항 유형 지정" closeHref={omrHref(selectedExam.id)} wide>
          <QuestionTypeAssignmentSheet
            exam={selectedExam}
            template={selectedTemplate}
            keyByNo={keyByNo}
            metaByNo={questionMetaByNo}
            questionTypes={questionTypes}
            canManageExam={canManageExam}
          />
        </RightSheet>
      )}

      {sp.typeManage === "1" && (
        <RightSheet title="유형관리" closeHref={selectedExam ? omrHref(selectedExam.id, { mode: selectedMode || "results" }) : "/omr"} wide>
          <QuestionTypeManagementTreeSheet
            questionTypes={questionTypes}
            baseHref={selectedExam ? omrHref(selectedExam.id, { mode: selectedMode || "results", typeManage: 1 }) : "/omr?typeManage=1"}
            selectedRootId={sp.typeRootId ?? ""}
            selectedMiddleId={sp.typeMiddleId ?? ""}
            canManageExam={canManageExam}
          />
        </RightSheet>
      )}

      {selectedExam && selectedMode === "upload" && (
        <RightSheet title="OMR 파일 업로드" closeHref={omrHref(selectedExam.id)}>
          <section style={sheetSection}>
            <h3 style={sheetTitle}>{selectedExam.title}</h3>
            <p style={muted}>{selectedRecord?.classGroupName || "반 미지정"} / {selectedExam.subject || selectedTemplate.subject} / {selectedExam.questionCount}문항</p>
            <div style={divider} />
            <OmrMultiUploadForm exams={[{ id: selectedExam.id, title: selectedExam.title }]} selectedExamId={selectedExam.id} />
          </section>
        </RightSheet>
      )}

      {selectedUpload && (
        <RightSheet title="OMR 결과 검수" closeHref={closeUploadHref} wide>
          <UploadReview
            upload={selectedUpload}
            reviewUploads={selectedExam?.uploads ?? []}
            template={selectedTemplate}
            keyByNo={keyByNo}
            recognizedByNo={recognizedByNo}
            latestResult={latestResult}
            resultItemByNo={resultItemByNo}
            students={students}
            exams={exams.map((exam) => ({ id: exam.id, title: exam.title }))}
          />
        </RightSheet>
      )}
    </main>
  );
}

function QuestionTypeAssignmentSheet({
  exam,
  template,
  keyByNo,
  metaByNo,
  questionTypes,
  canManageExam,
}: {
  exam: ExamWithUploads;
  template: ReturnType<typeof getOmrTemplate>;
  keyByNo: Map<number, AnswerKeyLite>;
  metaByNo: Map<number, QuestionMetaLite>;
  questionTypes: OmrQuestionTypeOption[];
  canManageExam: boolean;
}) {
  const questions = template.questions.slice(0, exam.questionCount);
  const detailCount = questionTypes.filter((type) => type.level === 3).length;
  const panelQuestions = questions.map((question) => {
    const answerKey = keyByNo.get(question.no);
    const meta = metaByNo.get(question.no);
    return {
      no: question.no,
      answer: answerKey?.answer ?? "",
      score: answerKey?.score ?? 1,
      subject: exam.subject ?? template.subject,
      examTitle: exam.title,
      answerKind: question.kind === "SHORT" ? "단답형" : "선택형",
      defaultTypeId: meta?.typeId ?? null,
      typeLabel: questionTypeLabel(meta) ?? "",
    };
  });

  return (
    <OmrQuestionTypeAssignmentPanel
      examId={exam.id}
      examTitle={exam.title}
      subject={exam.subject ?? template.subject}
      questions={panelQuestions}
      questionTypes={questionTypes}
      canManageExam={canManageExam && detailCount > 0}
      typeManageHref={omrHref(exam.id, { mode: "types", typeManage: 1 })}
      uploadHref={omrHref(exam.id, { mode: "upload" })}
    />
  );
}

function QuestionTypeManagementTreeSheet({
  questionTypes,
  baseHref,
  selectedRootId,
  selectedMiddleId,
  canManageExam,
}: {
  questionTypes: OmrQuestionTypeOption[];
  baseHref: string;
  selectedRootId: string;
  selectedMiddleId: string;
  canManageExam: boolean;
}) {
  const roots = questionTypes.filter((type) => type.level === 1);
  const middles = questionTypes.filter((type) => type.level === 2);
  const details = questionTypes.filter((type) => type.level === 3);
  const selectedRoot = roots.find((type) => type.id === selectedRootId) ?? null;
  const visibleMiddles = selectedRoot ? middles.filter((type) => type.parentId === selectedRoot.id) : [];
  const selectedMiddle = visibleMiddles.find((type) => type.id === selectedMiddleId) ?? null;
  const visibleDetails = selectedMiddle ? details.filter((type) => type.parentId === selectedMiddle.id) : [];
  const rootReturnTo = questionTypeManageHref(baseHref, selectedRoot?.id);
  const middleReturnTo = questionTypeManageHref(baseHref, selectedRoot?.id, selectedMiddle?.id);

  return (
    <section style={sheetSection}>
      <div style={sectionHead}>
        <div>
          <h3 style={sheetTitle}>OMR 문항 유형</h3>
          <p style={muted}>대분류를 선택하면 중분류를 추가할 수 있고, 중분류를 선택하면 세부 분류를 추가할 수 있습니다.</p>
        </div>
        {!canManageExam ? <span style={warningText}>조회 전용</span> : null}
      </div>
      <div style={typeManagerGrid}>
        <section style={typeManagerColumn}>
          <h4 style={typeManagerTitle}>대분류</h4>
          <div style={typeManagerList}>
            {roots.map((type) => (
              <QuestionTypeListItem
                key={type.id}
                type={type}
                href={questionTypeManageHref(baseHref, type.id)}
                returnTo={baseHref}
                selected={selectedRoot?.id === type.id}
                canManageExam={canManageExam}
              />
            ))}
            {roots.length === 0 ? <span style={muted}>등록된 대분류 없음</span> : null}
          </div>
          <QuestionTypeCreateForm level={1} returnTo={baseHref} disabled={!canManageExam} placeholder="대분류 추가" />
        </section>

        <section style={typeManagerColumn}>
          <h4 style={typeManagerTitle}>중분류</h4>
          <div style={typeManagerList}>
            {selectedRoot ? (
              <>
                <div style={typeManagerContext}>{selectedRoot.name}</div>
                {visibleMiddles.map((type) => (
                  <QuestionTypeListItem
                    key={type.id}
                    type={type}
                    href={questionTypeManageHref(baseHref, selectedRoot.id, type.id)}
                    returnTo={rootReturnTo}
                    selected={selectedMiddle?.id === type.id}
                    canManageExam={canManageExam}
                  />
                ))}
                {visibleMiddles.length === 0 ? <span style={muted}>등록된 중분류 없음</span> : null}
              </>
            ) : (
              <span style={muted}>대분류를 먼저 선택하세요</span>
            )}
          </div>
          <QuestionTypeCreateForm
            level={2}
            parentId={selectedRoot?.id}
            returnTo={rootReturnTo}
            disabled={!canManageExam || !selectedRoot}
            placeholder={selectedRoot ? `${selectedRoot.name} 중분류 추가` : "대분류 선택 필요"}
          />
        </section>

        <section style={typeManagerColumn}>
          <h4 style={typeManagerTitle}>세부 분류</h4>
          <div style={typeManagerList}>
            {selectedMiddle ? (
              <>
                <div style={typeManagerContext}>{selectedRoot ? `${selectedRoot.name} / ${selectedMiddle.name}` : selectedMiddle.name}</div>
                {visibleDetails.map((type) => (
                  <QuestionTypeListItem
                    key={type.id}
                    type={type}
                    returnTo={middleReturnTo}
                    canManageExam={canManageExam}
                  />
                ))}
                {visibleDetails.length === 0 ? <span style={muted}>등록된 세부 분류 없음</span> : null}
              </>
            ) : (
              <span style={muted}>중분류를 먼저 선택하세요</span>
            )}
          </div>
          <QuestionTypeCreateForm
            level={3}
            parentId={selectedMiddle?.id}
            returnTo={middleReturnTo}
            disabled={!canManageExam || !selectedMiddle}
            placeholder={selectedMiddle ? `${selectedMiddle.name} 세부 분류 추가` : "중분류 선택 필요"}
          />
        </section>
      </div>
    </section>
  );
}

function questionTypeManageHref(baseHref: string, rootId?: string | null, middleId?: string | null) {
  const [path, query = ""] = baseHref.split("?");
  const params = new URLSearchParams(query);
  params.set("typeManage", "1");
  params.delete("typeRootId");
  params.delete("typeMiddleId");
  if (rootId) params.set("typeRootId", rootId);
  if (middleId) params.set("typeMiddleId", middleId);
  const nextQuery = params.toString();
  return nextQuery ? `${path}?${nextQuery}` : path;
}

function QuestionTypeListItem({
  type,
  href,
  returnTo,
  selected = false,
  canManageExam,
}: {
  type: OmrQuestionTypeOption;
  href?: string;
  returnTo: string;
  selected?: boolean;
  canManageExam: boolean;
}) {
  const content = href ? (
    <Link href={href} style={typeManagerItemLink}>
      {type.name}
    </Link>
  ) : (
    <span style={typeManagerItemLink}>{type.name}</span>
  );

  return (
    <div className="omr-type-row" style={{ ...typeManagerItem, ...(selected ? typeManagerSelectedItem : {}) }}>
      {content}
      {canManageExam ? (
        <form action={deleteOmrQuestionTypeAction} style={typeDeleteForm}>
          <input type="hidden" name="typeId" value={type.id} />
          <input type="hidden" name="returnTo" value={returnTo} />
          <button type="submit" className="omr-type-delete" style={typeDeleteButton} aria-label={`${type.name} 삭제`} title="삭제">
            <Icon name="trash" size={14} />
          </button>
        </form>
      ) : null}
    </div>
  );
}

export function QuestionTypeManagementSheet({ questionTypes, returnTo, canManageExam }: { questionTypes: OmrQuestionTypeOption[]; returnTo: string; canManageExam: boolean }) {
  const roots = questionTypes.filter((type) => type.level === 1);
  const middles = questionTypes.filter((type) => type.level === 2);
  const details = questionTypes.filter((type) => type.level === 3);
  const typeById = new Map(questionTypes.map((type) => [type.id, type]));

  return (
    <section style={sheetSection}>
      <div style={sectionHead}>
        <div>
          <h3 style={sheetTitle}>OMR 문항 유형</h3>
          <p style={muted}>대분류, 중분류, 세부 분류 3단계 고정입니다. 문항에는 세부 분류 하나만 연결됩니다.</p>
        </div>
        {!canManageExam ? <span style={warningText}>조회 전용</span> : null}
      </div>
      <div style={typeManagerGrid}>
        <section style={typeManagerColumn}>
          <h4 style={typeManagerTitle}>대분류</h4>
          <div style={typeManagerList}>
            {roots.map((type) => <span key={type.id} style={typeManagerItem}>{type.name}</span>)}
            {roots.length === 0 ? <span style={muted}>등록된 대분류 없음</span> : null}
          </div>
          <QuestionTypeCreateForm level={1} returnTo={returnTo} disabled={!canManageExam} placeholder="대분류 추가" />
        </section>
        <section style={typeManagerColumn}>
          <h4 style={typeManagerTitle}>중분류</h4>
          <div style={typeManagerList}>
            {roots.map((root) => {
              const children = middles.filter((type) => type.parentId === root.id);
              return (
                <div key={root.id} style={typeGroup}>
                  <b>{root.name}</b>
                  {children.map((type) => <span key={type.id} style={typeManagerItem}>{type.name}</span>)}
                  <QuestionTypeCreateForm level={2} parentId={root.id} returnTo={returnTo} disabled={!canManageExam} placeholder={`${root.name} 중분류 추가`} />
                </div>
              );
            })}
            {roots.length === 0 ? <span style={muted}>대분류를 먼저 추가하세요.</span> : null}
          </div>
        </section>
        <section style={typeManagerColumn}>
          <h4 style={typeManagerTitle}>세부 분류</h4>
          <div style={typeManagerList}>
            {middles.map((middle) => {
              const root = middle.parentId ? typeById.get(middle.parentId) : null;
              const children = details.filter((type) => type.parentId === middle.id);
              return (
                <div key={middle.id} style={typeGroup}>
                  <b>{root ? `${root.name} / ${middle.name}` : middle.name}</b>
                  {children.map((type) => <span key={type.id} style={typeManagerItem}>{type.name}</span>)}
                  <QuestionTypeCreateForm level={3} parentId={middle.id} returnTo={returnTo} disabled={!canManageExam} placeholder={`${middle.name} 세부 분류 추가`} />
                </div>
              );
            })}
            {middles.length === 0 ? <span style={muted}>중분류를 먼저 추가하세요.</span> : null}
          </div>
        </section>
      </div>
    </section>
  );
}

function QuestionTypeCreateForm({ level, parentId, returnTo, disabled, placeholder }: { level: number; parentId?: string; returnTo: string; disabled: boolean; placeholder: string }) {
  return (
    <form action={createOmrQuestionTypeAction} style={typeCreateForm}>
      <input type="hidden" name="level" value={level} />
      <input type="hidden" name="returnTo" value={returnTo} />
      {parentId ? <input type="hidden" name="parentId" value={parentId} /> : null}
      <input name="name" placeholder={placeholder} maxLength={80} required style={miniInput} disabled={disabled} />
      <button style={tinyButton} disabled={disabled}>+</button>
    </form>
  );
}

function NewOmrExamSheet({
  classGroups,
  selectedClassGroup,
  selectedClassTest,
  selectedLesson,
  canManageExam,
}: {
  classGroups: OmrClassGroupOption[];
  selectedClassGroup: OmrClassGroupOption | null;
  selectedClassTest: ClassTestLite | null;
  selectedLesson: ClassLessonLite | null;
  canManageExam: boolean;
}) {
  const availableTests = selectedClassGroup?.classTests ?? [];
  const lessonOptions = selectedClassGroup ? omrLessonsForClassGroup(selectedClassGroup) : [];
  const singleLesson = selectedClassGroup && selectedClassTest?.type === ClassTestType.SINGLE ? classLessonForClassTest(selectedClassTest, lessonOptions) : null;
  const studentTestManagementHref = selectedClassGroup ? "/students?classGroupId=" + encodeURIComponent(selectedClassGroup.id) : "/students";

  return (
    <RightSheet title={"\uC0C8 OMR \uAC80\uC0AC"} closeHref="/omr">
      <section style={sheetSection}>
        <h3 style={sheetTitle}>{"\uBC18 \uC120\uD0DD"}</h3>
        <form action="/omr" style={twoCols}>
          <input type="hidden" name="new" value="1" />
          <select name="classGroupId" defaultValue={selectedClassGroup?.id ?? ""} style={input} required>
            <option value="">{"\uBC18 \uC120\uD0DD"}</option>
            {classGroups.map((classGroup) => (
              <option key={classGroup.id} value={classGroup.id}>
                {classGroup.name}{classGroup.grade ? " / " + classGroup.grade : ""}
              </option>
            ))}
          </select>
          <button style={secondaryButton}>{"\uBC18 \uC801\uC6A9"}</button>
        </form>
        {selectedClassGroup ? (
          <div style={sheetSubtleBox}>
            <b>{selectedClassGroup.name}</b>
            <span>{selectedClassGroup.subject || "\uACFC\uBAA9 \uBBF8\uC9C0\uC815"}{selectedClassGroup.grade ? " / " + selectedClassGroup.grade : ""}</span>
          </div>
        ) : null}
      </section>

      {selectedClassGroup ? (
        <section style={sheetSection}>
          <div style={sectionHead}>
            <h3 style={sheetTitle}>{"\uC2DC\uD5D8 \uC120\uD0DD"}</h3>
            <span style={muted}>{availableTests.length + "\uAC1C"}</span>
          </div>
          {availableTests.length > 0 ? (
            <form action="/omr" style={twoCols}>
              <input type="hidden" name="new" value="1" />
              <input type="hidden" name="classGroupId" value={selectedClassGroup.id} />
              <select name="classTestId" defaultValue={selectedClassTest?.id ?? ""} style={input} required>
                <option value="">{"\uC2DC\uD5D8 \uC120\uD0DD"}</option>
                {availableTests.map((test) => (
                  <option key={test.id} value={test.id}>{omrClassTestOptionLabel(test, lessonOptions)}</option>
                ))}
              </select>
              <button style={secondaryButton}>{"\uC2DC\uD5D8 \uC801\uC6A9"}</button>
            </form>
          ) : (
            <div style={testSetupCallout}>
              <div style={testSetupCopy}>
                <b>{"\uC774 \uBC18\uC5D0 \uB4F1\uB85D\uB41C \uC2DC\uD5D8\uC774 \uC5C6\uC2B5\uB2C8\uB2E4."}</b>
                <span>{"\uD559\uC0DD\uD604\uD669\uD310\uC73C\uB85C \uC774\uB3D9\uD574 \uC0C1\uB2E8 \uD14C\uC2A4\uD2B8 \uC548\uB0B4\uC758 \uC2DC\uD5D8 \uCD94\uAC00\uB97C \uB204\uB978 \uB4A4, \uC774 \uBC18\uC758 \uC2DC\uD5D8\uC744 \uBA3C\uC800 \uB4F1\uB85D\uD558\uC138\uC694."}</span>
              </div>
              <Link href={studentTestManagementHref} style={smallButton}>{"\uD559\uC0DD\uD604\uD669\uD310\uC5D0\uC11C \uC2DC\uD5D8 \uCD94\uAC00"}</Link>
            </div>
          )}
        </section>
      ) : null}

      {selectedClassGroup && selectedClassTest?.type === ClassTestType.REGULAR ? (
        <section style={sheetSection}>
          <h3 style={sheetTitle}>{"\uCC28\uC2DC \uC120\uD0DD"}</h3>
          <form action={createExamAction} style={omrCreateForm}>
            <input type="hidden" name="classGroupId" value={selectedClassGroup.id} />
            <input type="hidden" name="classTestId" value={selectedClassTest.id} />
            <div>
              <b>{selectedClassTest.name}</b>
              <p style={testChoiceMeta}>{classTestTypeText(selectedClassTest.type)}</p>
            </div>
            <select name="targetLessonId" defaultValue={selectedLesson ? omrLessonFormValue(selectedLesson) : ""} style={input} required>
              <option value="">{"\uBA87 \uCC28\uC2DC \uC2DC\uD5D8\uC778\uC9C0 \uC120\uD0DD"}</option>
              {lessonOptions.map((lesson) => (
                <option key={lesson.id} value={omrLessonFormValue(lesson)}>{lessonLabel(lesson)}</option>
              ))}
            </select>
            <OmrCreateSettingsFields />
            <button style={smallButton} disabled={!canManageExam}>{"\uAC80\uC0AC \uC0DD\uC131"}</button>
          </form>
        </section>
      ) : null}

      {selectedClassGroup && selectedClassTest?.type === ClassTestType.SINGLE ? (
        <section style={sheetSection}>
          <h3 style={sheetTitle}>{"\uAC80\uC0AC \uC0DD\uC131"}</h3>
          {singleLesson ? (
            <form action={createExamAction} style={omrCreateForm}>
              <input type="hidden" name="classGroupId" value={selectedClassGroup.id} />
              <input type="hidden" name="classTestId" value={selectedClassTest.id} />
              <input type="hidden" name="targetLessonId" value={omrLessonFormValue(singleLesson)} />
              <div>
                <b>{selectedClassTest.name}</b>
                <p style={testChoiceMeta}>{classTestTypeText(selectedClassTest.type)} / {singleClassTestDateLabel(selectedClassTest, lessonOptions)}</p>
              </div>
              <OmrCreateSettingsFields />
              <button style={smallButton} disabled={!canManageExam}>{"\uAC80\uC0AC \uC0DD\uC131"}</button>
            </form>
          ) : (
            <div style={testSetupCallout}>
              <div style={testSetupCopy}>
                <b>{"\uB2E8\uC77C \uC2DC\uD5D8\uC758 \uC5F0\uACB0 \uCC28\uC2DC\uB97C \uCC3E\uC744 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4."}</b>
                <span>{"\uD559\uC0DD\uD604\uD669\uD310\uC758 \uC2DC\uD5D8 \uAD00\uB9AC\uC5D0\uC11C \uD574\uB2F9 \uC2DC\uD5D8\uC758 \uC5F0\uACB0 \uCC28\uC2DC\uB97C \uB2E4\uC2DC \uC120\uD0DD\uD558\uC138\uC694."}</span>
              </div>
              <Link href={studentTestManagementHref} style={secondaryButton}>{"\uC5F0\uACB0 \uCC28\uC2DC \uC218\uC815\uD558\uAE30"}</Link>
            </div>
          )}
        </section>
      ) : null}
    </RightSheet>
  );
}

function OmrCreateSettingsFields() {
  return (
    <div style={omrCreateSettingsGrid}>
      <label style={omrCreateFieldLabel}>
        {"OMR \uD15C\uD50C\uB9BF"}
        <select name="templateType" defaultValue={OmrTemplateType.OTHER} style={input}>
          {omrTemplateList.map((template) => (
            <option key={template.type} value={template.type}>{template.label}</option>
          ))}
        </select>
      </label>
      <label style={omrCreateFieldLabel}>
        {"\uBB38\uD56D\uC218"}
        <input name="questionCount" type="number" min={1} max={200} placeholder="20" style={input} />
      </label>
      <label style={omrCreateFieldLabel}>
        {"\uCD1D\uC810"}
        <input name="totalScore" type="number" min={1} max={1000} placeholder="100" style={input} />
      </label>
    </div>
  );
}

const omrFallbackLessonCount = 12;
const omrMaxGeneratedLessons = DEFAULT_MAX_GENERATED_LESSONS;

type OmrLessonClassGroup = Pick<OmrClassGroupOption, "lessons" | "startDate" | "endDate" | "daysOfWeek" | "startTime" | "endTime" | "schedule">;

function omrLessonsForClassGroup(classGroup: OmrLessonClassGroup) {
  const scheduled = scheduledOmrLessons(classGroup);
  if (classGroup.lessons.length === 0) return scheduled.length > 0 ? scheduled : Array.from({ length: omrFallbackLessonCount }, (_, index) => generatedOmrLesson(index + 1));

  const storedByPosition = new Map(classGroup.lessons.map((lesson) => [lesson.position, lesson]));
  const storedMaxPosition = Math.max(...classGroup.lessons.map((lesson) => lesson.position));
  const generatedCount = scheduled.length > 0 ? scheduled.length : omrFallbackLessonCount;
  const baseCount = Math.max(storedMaxPosition, generatedCount);
  const baseLessons = scheduled.slice(0, baseCount);
  const lessons: ClassLessonLite[] = [];
  for (let position = 1; position <= baseCount; position += 1) {
    lessons.push(storedByPosition.get(position) ?? baseLessons[position - 1] ?? generatedOmrLesson(position));
  }
  for (const lesson of classGroup.lessons) {
    if (lesson.position > baseCount) lessons.push(lesson);
  }
  return lessons.sort((a, b) => a.position - b.position);
}

function generatedOmrLesson(position: number, lessonDate?: string | null): ClassLessonLite {
  return {
    id: "lesson_" + String(position),
    position,
    title: String(position) + "\uCC28\uC2DC",
    lessonDate: lessonDate ?? null,
  };
}

function omrLessonFormValue(lesson: ClassLessonLite) {
  return lesson.id;
}

function classLessonForClassTest(test: ClassTestLite, lessons: ClassLessonLite[]) {
  return (
    (test.classLessonId ? lessons.find((lesson) => lesson.id === test.classLessonId) ?? null : null) ??
    (test.lessonPosition ? lessons.find((lesson) => lesson.position === test.lessonPosition) ?? null : null) ??
    null
  );
}

function singleClassTestDateLabel(test: ClassTestLite, lessons: ClassLessonLite[]) {
  const lesson = classLessonForClassTest(test, lessons);
  const examDate = test.exams.find((exam) => exam.examDate)?.examDate?.slice(0, 10) ?? null;
  return lesson?.lessonDate ?? examDate ?? "\uB0A0\uC9DC \uBBF8\uC815";
}

function omrClassTestOptionLabel(test: ClassTestLite, lessons: ClassLessonLite[]) {
  if (test.type === ClassTestType.SINGLE) return test.name + " / " + classTestTypeText(test.type) + " / " + singleClassTestDateLabel(test, lessons);
  return test.name + " / " + classTestTypeText(test.type);
}

function scheduledOmrLessons(classGroup: OmrLessonClassGroup) {
  return [...generatedLessonDates(classGroup, omrMaxGeneratedLessons)].map(([position, lessonDate]) => generatedOmrLesson(position, lessonDate));
}
function classTestTypeText(type: ClassTestType) {
  return type === ClassTestType.REGULAR ? "\uC815\uAE30 \uC2DC\uD5D8" : "\uB2E8\uC77C \uC2DC\uD5D8";
}

function lessonLabel(lesson: ClassLessonLite) {
  return String(lesson.position) + "\uCC28\uC2DC" + (lesson.title ? " / " + lesson.title : "") + (lesson.lessonDate ? " / " + lesson.lessonDate : "");
}

function OmrWorkflow({
  exam,
  record,
  selectedMode,
  showNewSheet,
  uploadNotice,
  canManageExam,
}: {
  exam: ExamWithUploads | null;
  record: ExamRecord | null;
  selectedMode: string;
  showNewSheet: boolean;
  uploadNotice: ReturnType<typeof uploadNoticeMessage>;
  canManageExam: boolean;
}) {
  const workflow = getWorkflowState(exam, record, selectedMode, showNewSheet);
  const insights = exam ? buildResultInsights(exam) : null;
  const template = exam ? getOmrTemplate(exam.templateType) : null;
  const answerCount = exam?.answerKeys.length ?? 0;
  const uploads = exam?.uploads ?? [];
  const hasAnswers = answerCount > 0;
  const typeCount = exam?.questionMetas.filter((meta) => Boolean(meta.typeId)).length ?? 0;
  const hasQuestionTypes = typeCount > 0;
  const canRecognizeAll = uploads.length > 0;
  const canGradeAll = Boolean(exam && uploads.length > 0 && hasAnswers);
  const gradeableCount = uploads.filter((upload) =>
    upload.studentId &&
    (upload.recognizeStatus === "RECOGNIZED" || upload.recognizeStatus === "REVIEW_NEEDED" || upload.results.length > 0)
  ).length;
  const workflowStages = getWorkflowStages(workflow.currentStep, workflow.completedSteps);
  const currentStage = workflowStages.find((stage) => stage.active) ?? workflowStages[0];

  return (
    <section style={workflowPanel}>
      <div style={workflowDetails}>
        <div style={workflowSummary}>
          <div style={workflowSummaryMain}>
            <b>{exam && record ? exam.title : "시험을 먼저 선택하세요"}</b>
            <span style={muted}>
              {exam && record
                ? `현재 ${currentStage.no}단계: ${currentStage.label}`
                : "검사 목록에서 한 번 클릭하면 현재 진행 단계가 표시됩니다. 더블클릭하면 상세로 이동합니다."}
            </span>
          </div>
          <div style={workflowStepLine}>
            {workflowStages.map((stage) => (
              <span key={stage.no} style={{ ...workflowStepChip, ...(stage.complete ? workflowStepChipComplete : {}), ...(stage.active ? workflowStepChipActive : {}) }}>
                {stage.no}. {stage.label}
              </span>
            ))}
          </div>
        </div>

        {exam && record ? (
          <SelectedExamSummary exam={exam} record={record} />
        ) : (
          <div style={workflowEmptyState}>
            <div>
              <h2 style={sectionTitle}>시험을 먼저 선택하세요</h2>
              <p style={muted}>아래 검사 목록에서 시험을 선택하거나 새 OMR 검사를 만든 뒤 정답, 업로드, 채점 순서로 진행합니다.</p>
            </div>
            <Link href="/omr?new=1" style={smallButton}>+ OMR 검사</Link>
          </div>
        )}

        <div style={workflowGrid}>
        <WorkflowStageCard
          title="시험/반 선택"
          active={workflow.currentStep === 1}
          complete={workflow.completedSteps.has(1)}
        >
          {exam && record ? (
            <>
              <p style={stageMainText}>{exam.title}</p>
              <p style={muted}>
                {record.classGroupName || "반 미지정"} / {exam.subject || template?.subject || "-"} / {exam.examDate ? formatDate(exam.examDate) : "날짜 미지정"}
              </p>
            </>
          ) : (
            <p style={muted}>검사 목록에서 시험을 누르면 선택한 시험 기준으로 다음 작업이 열립니다.</p>
          )}
        </WorkflowStageCard>

        <WorkflowStageCard
          title="정답 확인"
          active={workflow.currentStep === 2}
          complete={workflow.completedSteps.has(2)}
        >
          {exam ? (
            <>
              <p style={stageMainText}>정답 {answerCount}/{exam.questionCount}문항</p>
              <p style={hasAnswers ? muted : warningText}>
                {hasAnswers ? "저장된 기준 답안으로 자동 채점할 수 있습니다." : "정답이 없으면 채점할 수 없습니다. 먼저 기준 답안을 저장하세요."}
              </p>
              <Link href={omrHref(exam.id, { mode: "answers" })} style={resultButton}>정답 입력/수정</Link>
            </>
          ) : (
            <p style={muted}>시험을 선택하면 정답 입력을 이어서 진행할 수 있습니다.</p>
          )}
        </WorkflowStageCard>

        <WorkflowStageCard
          title="문항 유형 지정"
          active={workflow.currentStep === 3}
          complete={workflow.completedSteps.has(3)}
        >
          {exam ? (
            <>
              <p style={stageMainText}>유형 {typeCount}/{exam.questionCount}문항</p>
              <p style={hasQuestionTypes ? muted : warningText}>
                유형은 선택 사항입니다. 지정하면 학생별 약한 유형과 반 전체 오답 유형을 더 정확히 볼 수 있습니다.
              </p>
              <Link href={omrHref(exam.id, { mode: "types" })} style={resultButton}>유형 지정/수정</Link>
            </>
          ) : (
            <p style={muted}>정답 저장 후 문항별 유형을 지정할 수 있습니다.</p>
          )}
        </WorkflowStageCard>

        <WorkflowStageCard
          title="답안 업로드"
          active={workflow.currentStep === 4}
          complete={workflow.completedSteps.has(4)}
        >
          {exam ? (
            <>
              <p style={stageMainText}>업로드 {uploads.length}개</p>
              <p style={muted}>파일 업로드 후 전화번호 뒤 8자리 인식과 학생 자동 매칭을 시도합니다.</p>
              {uploadNotice && (
                <p style={uploadNotice.tone === "error" ? dangerText : warningText}>{uploadNotice.message}</p>
              )}
              <Link href={omrHref(exam.id, { mode: "upload" })} style={resultButton}>PDF/이미지 업로드</Link>
            </>
          ) : (
            <p style={muted}>시험 선택 후 여러 OMR 파일을 한 번에 업로드할 수 있습니다.</p>
          )}
        </WorkflowStageCard>

        <WorkflowStageCard
          title="자동 채점 실행"
          active={workflow.currentStep === 5}
          complete={workflow.completedSteps.has(5)}
        >
          {exam ? (
            <>
              <p style={stageMainText}>처리 가능 {gradeableCount}/{uploads.length}건</p>
              <p style={!canGradeAll ? warningText : muted}>
                {!hasAnswers
                  ? "정답 저장이 필요합니다."
                  : uploads.length === 0
                    ? "채점할 업로드 파일이 없습니다."
                    : "전체 인식 또는 전체 채점을 한 번에 실행할 수 있습니다."}
              </p>
              <div style={workflowActionRow}>
                <form action={recognizeSelectedOmrUploadsAction} style={inlineForm}>
                  <input type="hidden" name="examId" value={exam.id} />
                  <input type="hidden" name="scope" value="all" />
                  <button style={secondaryButton} disabled={!canRecognizeAll}>전체 인식</button>
                </form>
                <form action={gradeSelectedOmrUploadsAction} style={inlineForm}>
                  <input type="hidden" name="examId" value={exam.id} />
                  <input type="hidden" name="scope" value="all" />
                  <button style={smallButton} disabled={!canManageExam || !canGradeAll}>전체 채점</button>
                </form>
              </div>
            </>
          ) : (
            <p style={muted}>시험, 정답, 업로드가 준비되면 자동 채점을 실행합니다.</p>
          )}
        </WorkflowStageCard>

        <WorkflowStageCard
          title="결과 확인"
          active={workflow.currentStep === 6}
          complete={workflow.completedSteps.has(6)}
        >
          {exam && record && insights ? (
            <>
              <div style={resultMetricGrid}>
                <MiniStat label="반 평균" value={formatScoreMetric(insights.averageScore)} />
                <MiniStat label="최고/최저" value={`${formatScoreMetric(insights.highScore)} / ${formatScoreMetric(insights.lowScore)}`} />
                <MiniStat label="보충 필요" value={`${insights.remedialStudents.length}명`} />
              </div>
              {insights.topWrongQuestions.length > 0 ? (
                <div style={wrongQuestionList}>
                  {insights.topWrongQuestions.map((question) => (
                    <span key={question.questionNo} style={wrongQuestionPill}>
                      {question.questionNo}번 {formatPercent(question.rate)}
                    </span>
                  ))}
                </div>
              ) : (
                <p style={muted}>채점된 문항이 있으면 오답률 높은 문항이 표시됩니다.</p>
              )}
              {insights.remedialStudents.length > 0 && (
                <div style={remedialList}>
                  {insights.remedialStudents.slice(0, 4).map((student) => (
                    <span key={student.id} style={remedialPill}>
                      {student.name} {formatScoreMetric(student.score)}
                    </span>
                  ))}
                  {insights.remedialStudents.length > 4 && (
                    <span style={remedialPill}>외 {insights.remedialStudents.length - 4}명</span>
                  )}
                </div>
              )}
              <Link href={omrHref(exam.id)} style={resultButton}>학생별 결과 보기</Link>
            </>
          ) : (
            <p style={muted}>채점 가능한 데이터가 아직 없습니다. 정답, 업로드, 채점을 마치면 결과 요약이 표시됩니다.</p>
          )}
        </WorkflowStageCard>
        </div>
      </div>
    </section>
  );
}

function WorkflowStageCard({
  title,
  active,
  complete,
  children,
}: {
  title: string;
  active: boolean;
  complete: boolean;
  children: ReactNode;
}) {
  return (
    <section style={{ ...stageCard, ...(active ? stageCardActive : {}), ...(complete ? stageCardComplete : {}) }}>
      <div style={stageHeader}>
        <StatusBadge tone={complete ? "green" : active ? "blue" : "gray"}>{complete ? "완료" : active ? "진행 중" : "대기"}</StatusBadge>
      </div>
      <h3 style={stageTitle}>{title}</h3>
      <div style={stageBody}>{children}</div>
    </section>
  );
}

function SelectedExamSummary({ exam, record }: { exam: ExamWithUploads; record: ExamRecord }) {
  const template = getOmrTemplate(exam.templateType);
  const lessonText = exam.classLesson ? lessonLabel(exam.classLesson) : exam.lessonPosition ? `${exam.lessonPosition}차시` : "차시 미지정";
  const testTypeText = exam.classTest ? classTestTypeText(exam.classTest.type) : "시험 미연결";
  const totalScore = exam.totalScore ?? exam.classTest?.totalScore ?? null;

  return (
    <div style={summaryCard}>
      <div>
        <p style={eyebrow}>선택된 검사</p>
        <h2 style={summaryTitle}>{exam.title}</h2>
        <p style={muted}>{record.classGroupName || "반 미지정"} / {exam.subject || template.subject} / {lessonText} / {testTypeText}</p>
      </div>
      <div style={summaryMetaGrid}>
        <SummaryItem label="검사명" value={exam.title} />
        <SummaryItem label="시험" value={exam.classTest?.name ?? "시험 미연결"} />
        <SummaryItem label="문항/총점" value={`${exam.questionCount}문항 / ${totalScore ?? "-"}점`} />
        <SummaryItem label="업로드" value={`${record.totalFiles}개`} />
        <SummaryItem label="매칭/인식" value={`${record.matchedCount}/${record.totalFiles} / ${record.recognizedCount}/${record.totalFiles}`} />
        <SummaryItem label="상태" value={recordStatusText(record.status)} />
      </div>
    </div>
  );
}
function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div style={summaryItem}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

const workflowStageLabels = [
  "시험/반 선택",
  "정답 확인",
  "문항 유형 지정",
  "답안 업로드",
  "자동 채점 실행",
  "결과 확인",
] as const;

function getWorkflowStages(currentStep: number, completedSteps: Set<number>) {
  return workflowStageLabels.map((label, index) => {
    const no = index + 1;
    return {
      no,
      label,
      active: currentStep === no,
      complete: completedSteps.has(no),
    };
  });
}

type OmrResultInsights = {
  gradedCount: number;
  averageScore: number | null;
  highScore: number | null;
  lowScore: number | null;
  remedialStudents: Array<{ id: string; name: string; score: number; percent: number | null; reviewNeededCount: number }>;
  topWrongQuestions: Array<{ questionNo: number; total: number; wrong: number; rate: number }>;
  topWrongTypes: Array<{ label: string; total: number; wrong: number; rate: number }>;
};

function getWorkflowState(exam: ExamWithUploads | null, record: ExamRecord | null, selectedMode: string, showNewSheet: boolean) {
  const completedSteps = new Set<number>();
  if (exam) completedSteps.add(1);
  if (exam && exam.answerKeys.length > 0) completedSteps.add(2);
  if (exam && exam.questionMetas.some((meta) => Boolean(meta.typeId))) completedSteps.add(3);
  if (exam && exam.uploads.length > 0) completedSteps.add(4);
  if (record && record.gradedCount > 0) completedSteps.add(5);

  let currentStep = 1;
  if (showNewSheet || !exam) {
    currentStep = 1;
  } else if (selectedMode === "answers" || exam.answerKeys.length === 0) {
    currentStep = 2;
  } else if (selectedMode === "types") {
    currentStep = 3;
  } else if (selectedMode === "upload" || exam.uploads.length === 0) {
    currentStep = 4;
  } else if (record && record.gradedCount === 0) {
    currentStep = 5;
  } else {
    currentStep = 6;
  }

  return { currentStep, completedSteps };
}

function buildResultInsights(exam: ExamWithUploads): OmrResultInsights {
  const gradedUploads = exam.uploads
    .map((upload) => ({ upload, result: upload.results[0] ?? null }))
    .filter((item): item is { upload: ExamUploadLite; result: ResultWithItems } => Boolean(item.result));
  const scores = gradedUploads.map(({ result }) => result.totalScore);
  const averageScore = scores.length ? Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10 : null;
  const highScore = scores.length ? Math.max(...scores) : null;
  const lowScore = scores.length ? Math.min(...scores) : null;
  const questionStats = new Map<number, { questionNo: number; total: number; wrong: number }>();
  const metaByNo = new Map(exam.questionMetas.map((meta) => [meta.questionNo, meta]));
  const typeStats = new Map<string, { label: string; total: number; wrong: number }>();

  for (const { result } of gradedUploads) {
    for (const item of result.items) {
      const correct = item.status === ExamResultStatus.CORRECT;
      const current = questionStats.get(item.questionNo) ?? { questionNo: item.questionNo, total: 0, wrong: 0 };
      current.total += 1;
      if (!correct) current.wrong += 1;
      questionStats.set(item.questionNo, current);

      const meta = metaByNo.get(item.questionNo);
      const typeLabel = questionTypeLabel(meta);
      if (typeLabel) {
        const typeCurrent = typeStats.get(typeLabel) ?? { label: typeLabel, total: 0, wrong: 0 };
        typeCurrent.total += 1;
        if (!correct) typeCurrent.wrong += 1;
        typeStats.set(typeLabel, typeCurrent);
      }
    }
  }

  const remedialStudents = gradedUploads
    .map(({ upload, result }) => {
      const percent = result.maxScore > 0 ? Math.round((result.totalScore / result.maxScore) * 1000) / 10 : null;
      return {
        id: upload.id,
        name: upload.student?.name ?? upload.fileName,
        score: result.totalScore,
        percent,
        reviewNeededCount: result.reviewNeededCount,
      };
    })
    .filter((student) => (student.percent !== null && student.percent < 60) || student.reviewNeededCount > 0)
    .sort((a, b) => (a.percent ?? 101) - (b.percent ?? 101));

  const topWrongQuestions = Array.from(questionStats.values())
    .filter((question) => question.total > 0 && question.wrong > 0)
    .map((question) => ({ ...question, rate: question.wrong / question.total }))
    .sort((a, b) => b.rate - a.rate || b.wrong - a.wrong || a.questionNo - b.questionNo)
    .slice(0, 5);

  const topWrongTypes = Array.from(typeStats.values())
    .filter((type) => type.total > 0 && type.wrong > 0)
    .map((type) => ({ ...type, rate: type.wrong / type.total }))
    .sort((a, b) => b.rate - a.rate || b.wrong - a.wrong || a.label.localeCompare(b.label, "ko-KR"))
    .slice(0, 5);

  return { gradedCount: gradedUploads.length, averageScore, highScore, lowScore, remedialStudents, topWrongQuestions, topWrongTypes };
}

function questionTypeLabel(meta?: QuestionMetaLite | null) {
  if (!meta) return null;
  return [meta.primaryType, meta.secondaryType, meta.detailType].filter(Boolean).join(" / ") || null;
}

function compareOmrUploadByStudentName(a: ExamUploadLite, b: ExamUploadLite) {
  if (a.student && !b.student) return -1;
  if (!a.student && b.student) return 1;

  const nameCompare = (a.student?.name ?? "").localeCompare(b.student?.name ?? "", "ko-KR", { numeric: true, sensitivity: "base" });
  if (nameCompare !== 0) return nameCompare;

  return a.fileName.localeCompare(b.fileName, "ko-KR", { numeric: true, sensitivity: "base" });
}

function ExamDetail({
  exam,
  record,
  students,
  applyError,
  overwriteCount,
  appliedCount,
}: {
  exam: ExamWithUploads;
  record: ExamRecord;
  students: StudentOption[];
  applyError: string;
  overwriteCount: number;
  appliedCount: number;
}) {
  const template = getOmrTemplate(exam.templateType);
  const bulkFormId = `omr-bulk-${exam.id}`;
  const canBulkRegister = exam.uploads.length > 0 && exam.answerKeys.length > 0;
  const unmatchedUploadCount = exam.uploads.filter((upload) => !upload.studentId).length;
  const missingResultCount = exam.uploads.filter((upload) => upload.studentId && upload.results.length === 0).length;
  const duplicateMatchedStudentIds = duplicateMatchedStudentIdsForUploads(exam.uploads);
  const duplicateStudentCount = duplicateMatchedStudentIds.size;
  const canApplyScores = Boolean(exam.classGroupId && exam.classTestId && exam.uploads.length > 0 && unmatchedUploadCount === 0 && missingResultCount === 0 && duplicateStudentCount === 0);
  const applyErrorText = applyError ? omrApplyErrorMessage(applyError, { unmatchedUploadCount, missingResultCount, duplicateStudentCount }) : "";
  const sortedUploads = [...exam.uploads].sort(compareOmrUploadByStudentName);

  async function bulkOmrAction(formData: FormData) {
    "use server";
    const intent = String(formData.get("intent") ?? "");
    const [action, scope = "selected"] = intent.split(":");

    formData.set("scope", scope === "all" ? "all" : "selected");
    if (scope === "all") formData.delete("uploadIds");

    if (action === "recognize") {
      return recognizeSelectedOmrUploadsAction(formData);
    }

    if (action === "delete") {
      return deleteSelectedOmrUploadsAction(formData);
    }

    return gradeSelectedOmrUploadsAction(formData);
  }

  return (
    <section style={detailGrid}>
      <section style={card}>
        <div style={sectionHead}>
          <div>
            <h2 style={sectionTitle}>{exam.title}</h2>
            <p style={muted}>{exam.subject || template.subject} / {template.label} / {formatDate(exam.createdAt)}</p>
          </div>
          <div style={inlineForm}>
            <Link href={omrHref(exam.id, { mode: "answers" })} style={lightButton}>정답</Link>
            <Link href={omrHref(exam.id, { mode: "upload" })} style={smallButton}>파일 업로드</Link>
            <StatusBadge tone={recordTone(record.status)}>{recordStatusText(record.status)}</StatusBadge>
          </div>
        </div>
        <div style={miniStats}>
          <MiniStat label="파일" value={`${record.totalFiles}`} />
          <MiniStat label="매칭" value={`${record.matchedCount}/${record.totalFiles}`} />
          <MiniStat label="인식" value={`${record.recognizedCount}/${record.totalFiles}`} />
          <MiniStat label="검수 필요" value={`${record.reviewNeededCount}`} />
          <MiniStat label="등록" value={`${record.registeredCount}`} />
        </div>
      </section>
        <div style={applyPanel}>
          <div style={applyPanelSummary}>
            <b>최종 확인 및 일괄 적용</b>
            <span>{record.classGroupName || "반 미지정"} / {exam.title}</span>
            <span>응시 {exam.uploads.length}명 / 매칭 {record.matchedCount}명 / 미매칭 {unmatchedUploadCount}명 / 미채점 {missingResultCount}명</span>
            {duplicateStudentCount > 0 ? <span style={dangerText}>중복 매칭 {duplicateStudentCount}건을 해결해주세요.</span> : null}
            {overwriteCount > 0 ? <span style={warningText}>기존 점수가 있는 학생 {overwriteCount}명이 있습니다. 덮어쓰려면 확인을 체크하세요.</span> : null}
            {appliedCount > 0 ? <span style={successText}>{appliedCount}명 점수를 학생현황판에 적용했습니다.</span> : null}
            {applyErrorText ? <span style={dangerText}>{applyErrorText}</span> : null}
          </div>
          <form action={applyOmrResultsToStudentScoresAction} style={applyForm}>
            <input type="hidden" name="examId" value={exam.id} />
            <label style={overwriteCheck}>
              <input type="checkbox" name="confirmOverwrite" value="1" defaultChecked={overwriteCount > 0} />
              기존 점수 덮어쓰기
            </label>
            <button style={primaryButton} disabled={!canApplyScores}>최종 확인 및 일괄 적용</button>
          </form>
        </div>

      <section style={card}>
        <form id={bulkFormId} action={bulkOmrAction}>
          <input type="hidden" name="examId" value={exam.id} />
        </form>
        <div style={sectionHead}>
          <h2 style={sectionTitle}>학생별 결과 요약</h2>
          <div style={inlineForm}>
            <button type="submit" form={bulkFormId} name="intent" value="recognize:all" style={smallButton} disabled={exam.uploads.length === 0}>전체 인식</button>
            <button type="submit" form={bulkFormId} name="intent" value="grade:all" style={secondaryButton} disabled={!canBulkRegister}>전체 채점</button>
            <OmrBulkSubmitButton
              form={bulkFormId}
              name="intent"
              value="delete:selected"
              message="선택한 OMR 답안지를 삭제할까요? 업로드 파일과 인식 답안도 함께 삭제됩니다."
              style={dangerButton}
              disabled={exam.uploads.length === 0}
            >
              선택 삭제
            </OmrBulkSubmitButton>
            <form action={deleteDuplicateOmrUploadsAction} style={inlineDeleteForm}>
              <input type="hidden" name="examId" value={exam.id} />
              <OmrBulkSubmitButton
                message="중복 매칭된 답안지를 학생별 1개만 남기고 삭제할까요? 채점 결과가 있는 답안지를 우선 보존합니다."
                style={warningButton}
                disabled={duplicateStudentCount === 0}
              >
                중복 정리
              </OmrBulkSubmitButton>
            </form>
          </div>
        </div>
        <div style={tableWrap}>
          <table style={table}>
            <thead>
              <tr>
                <Th>선택</Th>
                <Th>파일명</Th>
                <Th>인식 전화번호</Th>
                <Th>매칭된 학생</Th>
                <Th>매칭 상태</Th>
                <Th>답안 인식 상태</Th>
                <Th>점수</Th>
                <Th>정답 수</Th>
                <Th>오답 수</Th>
                <Th>미응답 수</Th>
                <Th>검수 필요 수</Th>
                <Th>성적 등록 상태</Th>
                <Th>답안 확인</Th>
                <Th>관리</Th>
              </tr>
            </thead>
            <tbody>
              {sortedUploads.map((upload) => {
                const result = upload.results[0];
                const displayMatchStatus = effectiveUploadMatchStatus(upload, duplicateMatchedStudentIds);
                const duplicateMatch = hasDuplicateStudentMatch(upload, duplicateMatchedStudentIds);
                const reviewNeeded = (upload.recognizedAnswers as Array<{ status: OmrAnswerStatus }>).some(
                  (answer) => answer.status === OmrAnswerStatus.REVIEW_NEEDED || answer.status === OmrAnswerStatus.MULTIPLE
                );
                const reviewNeededCount = result?.reviewNeededCount ?? (reviewNeeded ? 1 : 0);
                const canRegister = Boolean(
                  exam.answerKeys.length > 0 &&
                  upload.studentId &&
                    (upload.recognizeStatus === "RECOGNIZED" || upload.recognizeStatus === "REVIEW_NEEDED")
                );
                return (
                  <tr key={upload.id}>
                    <Td>
                      <input form={bulkFormId} type="checkbox" name="uploadIds" value={upload.id} aria-label={`${upload.fileName} 선택`} style={rowCheckbox} />
                    </Td>
                    <Td>
                      <b>{upload.fileName}</b>
                      <div style={subText}>{formatBytes(upload.fileSize)} / {formatDate(upload.createdAt)}</div>
                    </Td>
                    <Td>
                      {formatPhoneLast8(upload.phoneLast8)}
                      <div style={subText}>{phoneRecognizeStatusText(upload.phoneRecognizeStatus)}</div>
                    </Td>
                    <Td>
                      {upload.student ? (
                        <Link href={`/omr/uploads/${upload.id}`} style={resultButton}>
                          {studentLabel(upload.student)}
                        </Link>
                      ) : (
                        <span style={dangerText}>매칭 필요</span>
                      )}
                      <MatchMiniForm upload={upload} students={students} />
                    </Td>
                    <Td>
                      <StatusBadge tone={matchTone(displayMatchStatus)}>{matchStatusText(displayMatchStatus)}</StatusBadge>
                      {duplicateMatch ? <div style={dangerSubText}>같은 학생으로 매칭된 파일이 더 있습니다.</div> : null}
                    </Td>
                    <Td><StatusBadge tone={recognizeTone(upload.recognizeStatus)}>{recognizeStatusText(upload.recognizeStatus)}</StatusBadge></Td>
                    <Td>{result ? `${result.totalScore}/${result.maxScore || exam.questionCount}` : "-"}</Td>
                    <Td>{result?.correctCount ?? "-"}</Td>
                    <Td>{result?.wrongCount ?? "-"}</Td>
                    <Td>{result?.blankCount ?? "-"}</Td>
                    <Td>{reviewNeededCount}</Td>
                    <Td><StatusBadge tone={result ? "green" : canRegister ? "yellow" : "gray"}>{result ? "채점 완료" : canRegister ? "채점 가능" : "대기"}</StatusBadge></Td>
                    <Td><Link href={`/omr/uploads/${upload.id}`} style={resultButton}>답안 확인</Link></Td>
                    <Td>
                      <form action={deleteOmrUploadAction}>
                        <input type="hidden" name="uploadId" value={upload.id} />
                        <input type="hidden" name="examId" value={exam.id} />
                        <OmrUploadDeleteButton fileName={upload.fileName} />
                      </form>
                    </Td>
                  </tr>
                );
              })}
              {exam.uploads.length === 0 && (
                <tr>
                  <td colSpan={14} style={emptyCell}>아직 업로드된 파일이 없습니다.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}

function UploadReview({
  upload,
  reviewUploads,
  template,
  keyByNo,
  recognizedByNo,
  latestResult,
  resultItemByNo,
  students,
  exams,
}: {
  upload: SelectedUpload;
  reviewUploads: ExamUploadLite[];
  template: ReturnType<typeof getOmrTemplate>;
  keyByNo: Map<number, { answer: string; score: number }>;
  recognizedByNo: Map<number, RecognizedAnswerLite>;
  latestResult: ResultWithItems | null;
  resultItemByNo: Map<number, ResultItemLite>;
  students: StudentOption[];
  exams: Array<{ id: string; title: string }>;
}) {
  const questions = template.questions.slice(0, upload.exam?.questionCount ?? template.questionCount);
  const lowConfidenceQuestions = questions
    .map((question) => ({ question, recognized: recognizedByNo.get(question.no) }))
    .filter(({ recognized }) =>
      (recognized?.confidence ?? 1) <= 0.5 ||
      recognized?.status === OmrAnswerStatus.REVIEW_NEEDED ||
      recognized?.status === OmrAnswerStatus.MULTIPLE
    );
  const currentIndex = reviewUploads.findIndex((item) => item.id === upload.id);
  const previousUpload = currentIndex > 0 ? reviewUploads[currentIndex - 1] : null;
  const nextUpload = currentIndex >= 0 && currentIndex < reviewUploads.length - 1 ? reviewUploads[currentIndex + 1] : null;
  const duplicateMatchedStudentIds = duplicateMatchedStudentIdsForUploads(reviewUploads);
  const displayMatchStatus = effectiveUploadMatchStatus(upload, duplicateMatchedStudentIds);
  const duplicateMatch = hasDuplicateStudentMatch(upload, duplicateMatchedStudentIds);

  return (
    <div style={studentReviewGrid}>
      <aside style={reviewStudentPane}>
        <div style={sectionHead}>
          <h3 style={smallTitle}>학생 리스트</h3>
          <span style={muted}>{reviewUploads.length}명</span>
        </div>
        <div style={studentNavButtons}>
          {previousUpload ? (
            <Link href={reviewUploadHref(previousUpload.id)} style={secondaryButton}>이전</Link>
          ) : (
            <span style={disabledNav}>이전</span>
          )}
          {nextUpload ? (
            <Link href={reviewUploadHref(nextUpload.id)} style={secondaryButton}>다음</Link>
          ) : (
            <span style={disabledNav}>다음</span>
          )}
        </div>
        <div style={reviewStudentList}>
          {reviewUploads.map((item) => (
            <ReviewStudentItem key={item.id} upload={item} selected={item.id === upload.id} duplicateMatch={hasDuplicateStudentMatch(item, duplicateMatchedStudentIds)} />
          ))}
        </div>
      </aside>

      <section style={reviewPreviewPane}>
        <div style={sectionHead}>
          <div>
            <h2 style={sectionTitle}>{upload.student?.name ?? "매칭된 학생 없음"}</h2>
            <p style={muted}>{formatPhoneLast8(upload.phoneLast8)} / {upload.fileName}</p>
          </div>
          <StatusBadge tone={recognizeTone(upload.recognizeStatus)}>{recognizeStatusText(upload.recognizeStatus)}</StatusBadge>
        </div>
        <OmrReviewPreview
          filePath={upload.previewImagePath ?? upload.filePath}
          fileType={upload.previewImagePath ? "image/png" : upload.fileType}
          fileName={upload.fileName}
        />
      </section>

      <section style={reviewAnswerPane}>
        <section style={compactPanel}>
          <div style={sectionHead}>
            <h3 style={smallTitle}>신뢰도 낮은 문항</h3>
            {latestResult && <StatusBadge tone="green">{latestResult.totalScore}/{latestResult.maxScore || upload.exam?.questionCount || template.questionCount}</StatusBadge>}
          </div>
          {lowConfidenceQuestions.length > 0 ? (
            <div style={lowQuestionList}>
              {lowConfidenceQuestions.map(({ question, recognized }) => (
                <a key={question.no} href={`#omr-question-${question.no}`} style={lowQuestionItem}>
                  <b>{question.no}번</b>
                  <span>자동 {recognized?.recognizedAnswer || "-"}</span>
                  <span>{formatConfidence(recognized?.confidence)}</span>
                  <StatusBadge tone="yellow">{answerStatusText(recognized?.status)}</StatusBadge>
                </a>
              ))}
            </div>
          ) : (
            <div style={emptyBox}>확인 필요 문항 없음</div>
          )}
        </section>

        <section style={compactPanel}>
          <h3 style={smallTitle}>학생 매칭 / 검사 설정</h3>
          <p style={muted}>
            인식 전화번호: <b>{formatPhoneLast8(upload.phoneLast8)}</b> / {phoneRecognizeStatusText(upload.phoneRecognizeStatus)} / {matchStatusText(displayMatchStatus)}
          </p>
          {duplicateMatch ? <p style={dangerText}>같은 학생으로 매칭된 파일이 더 있습니다. 중복 업로드인지 확인해주세요.</p> : null}
          <div style={reviewInlineForms}>
            <form action={updateOmrUploadMatchAction} style={reviewInlineForm}>
              <input type="hidden" name="uploadId" value={upload.id} />
              <input name="phoneLast8" defaultValue={upload.phoneLast8 ?? ""} placeholder="전화번호 뒤 8자리" style={miniInput} />
              <select name="studentId" defaultValue={upload.student?.id ?? ""} style={miniInput}>
                <option value="">학생 선택</option>
                {students.map((student) => (
                  <option key={student.id} value={student.id}>{studentLabel(student)}</option>
                ))}
              </select>
              <button style={secondaryButton}>매칭 저장</button>
            </form>
            <form action={updateOmrUploadSetupAction} style={reviewInlineForm}>
              <input type="hidden" name="uploadId" value={upload.id} />
              <select name="examId" defaultValue={upload.examId ?? ""} style={miniInput}>
                {exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.title}</option>)}
              </select>
              <select name="templateType" defaultValue={upload.templateType} style={miniInput}>
                {omrTemplateList.map((templateOption) => (
                  <option key={templateOption.type} value={templateOption.type}>{templateOption.label}</option>
                ))}
              </select>
              <button style={secondaryButton}>설정 저장</button>
            </form>
          </div>
        </section>

        <form action={gradeOmrAction} style={answerReviewForm}>
          <input type="hidden" name="uploadId" value={upload.id} />
          <div style={sectionHead}>
            <div>
              <h3 style={smallTitle}>답안 / 정답 비교표</h3>
              <p style={muted}>수정 답을 바꾼 뒤 재채점하면 최종 답과 정오 여부가 갱신됩니다.</p>
            </div>
          </div>
          <div style={reviewTableWrap}>
            <table style={table}>
              <thead>
                <tr>
                  <Th>번호</Th>
                  <Th>학생 답</Th>
                  <Th>자동</Th>
                  <Th>수정 답</Th>
                  <Th>최종 답</Th>
                  <Th>정답</Th>
                  <Th>O/X</Th>
                  <Th>신뢰도</Th>
                  <Th>상태</Th>
                </tr>
              </thead>
              <tbody>
                {questions.map((question) => (
                  <QuestionRow
                    key={question.no}
                    question={question}
                    recognized={recognizedByNo.get(question.no)}
                    answerKey={keyByNo.get(question.no)}
                    resultItem={resultItemByNo.get(question.no)}
                    compact
                  />
                ))}
              </tbody>
            </table>
          </div>
          <div style={reviewFooter}>
            <button formAction={saveOmrCorrectionsAction} style={secondaryButton} disabled={!upload.exam}>수정 저장</button>
            <button style={primaryButton} disabled={!upload.student}>재채점</button>
            <button style={primaryButton} disabled={!upload.student || !latestResult}>학생 성적에 등록</button>
            <Link href={closeUploadHrefFor(upload)} style={lightButton}>닫기</Link>
          </div>
          {!upload.student && <p style={dangerText}>성적을 저장하려면 학생 매칭이 필요합니다.</p>}
        </form>
      </section>
    </div>
  );
}

function ReviewStudentItem({ upload, selected, duplicateMatch = false }: { upload: ExamUploadLite; selected: boolean; duplicateMatch?: boolean }) {
  const result = upload.results[0];
  const needsReview =
    upload.recognizeStatus === "REVIEW_NEEDED" ||
    upload.recognizeStatus === "FAILED" ||
    upload.recognizedAnswers.some((answer) => answer.status === OmrAnswerStatus.REVIEW_NEEDED || answer.status === OmrAnswerStatus.MULTIPLE);
  const statusText = duplicateMatch ? "중복 매칭" : needsReview ? "검수 필요" : recognizeStatusText(upload.recognizeStatus);

  return (
    <Link
      href={reviewUploadHref(upload.id)}
      style={{ ...reviewStudentItem, ...(selected ? reviewStudentSelected : {}), ...(needsReview || duplicateMatch ? reviewStudentNeedsReview : {}) }}
    >
      <div style={reviewStudentName}>{upload.student?.name ?? "학생 매칭 필요"}</div>
      <div style={reviewStudentMeta}>{formatPhoneLast8(upload.phoneLast8)} / {result ? `${result.totalScore}점` : "미채점"}</div>
      <div style={reviewStudentMeta}>{statusText}</div>
    </Link>
  );
}

function reviewUploadHref(uploadId: string) {
  return `/omr/uploads/${uploadId}`;
}

function closeUploadHrefFor(upload: Pick<SelectedUpload, "examId">) {
  return upload.examId ? omrHref(upload.examId) : "/omr";
}

function answerStatusText(status?: OmrAnswerStatus | null) {
  return answerStatusOptions.find(([value]) => value === status)?.[1] ?? "확인 필요";
}

function MatchMiniForm({ upload, students }: { upload: Pick<ExamUploadLite, "id" | "phoneLast8" | "student">; students: StudentOption[] }) {
  return (
    <details style={miniDetails}>
      <summary>수정</summary>
      <form action={updateOmrUploadMatchAction} style={miniStack}>
        <input type="hidden" name="uploadId" value={upload.id} />
        <input name="phoneLast8" defaultValue={upload.phoneLast8 ?? ""} placeholder="0000-0000" style={miniInput} />
        <select name="studentId" defaultValue={upload.student?.id ?? ""} style={miniInput}>
          <option value="">학생</option>
          {students.map((student) => (
            <option key={student.id} value={student.id}>{studentLabel(student)}</option>
          ))}
        </select>
        <button style={tinyButton}>저장</button>
      </form>
    </details>
  );
}

function AnswerKeyGrid({ questions, keyByNo }: { questions: OmrTemplateQuestion[]; keyByNo: Map<number, { answer: string; score: number }> }) {
  return (
    <div style={answerGrid}>
      {questions.map((question) => {
        const saved = keyByNo.get(question.no);
        return (
          <label key={question.no} style={answerCell}>
            <span>{question.no}</span>
            <AnswerInput name={`correct-${question.no}`} question={question} defaultValue={saved?.answer ?? ""} />
            <input name={`score-${question.no}`} type="number" min={0} defaultValue={saved?.score ?? 1} style={scoreInput} />
          </label>
        );
      })}
    </div>
  );
}

function QuestionRow({
  question,
  recognized,
  answerKey,
  resultItem,
  compact = false,
}: {
  question: OmrTemplateQuestion;
  recognized?: { recognizedAnswer: string | null; correctedAnswer: string | null; finalAnswer?: string | null; status: OmrAnswerStatus; confidence: number | null };
  answerKey?: { answer: string; score: number };
  resultItem?: { status: ExamResultStatus; studentAnswer: string | null; correctAnswer: string | null; score: number };
  compact?: boolean;
}) {
  const studentAnswer = resultItem?.studentAnswer ?? recognized?.finalAnswer ?? recognized?.correctedAnswer ?? recognized?.recognizedAnswer ?? "";
  const finalAnswer = recognized?.finalAnswer ?? recognized?.correctedAnswer ?? recognized?.recognizedAnswer ?? "";
  const correctAnswer = resultItem?.correctAnswer ?? answerKey?.answer ?? "";
  const status = recognized?.status ?? (studentAnswer ? OmrAnswerStatus.MANUAL : OmrAnswerStatus.BLANK);
  const ox = resultItem
    ? resultItem.status === ExamResultStatus.CORRECT
      ? "O"
      : resultItem.status === ExamResultStatus.WRONG
        ? "X"
        : resultStatusText(resultItem.status)
    : studentAnswer && correctAnswer
      ? studentAnswer === correctAnswer
        ? "O"
        : "X"
      : "-";
  const rowStyle = resultItem ? resultRowStyle(resultItem.status) : status === OmrAnswerStatus.REVIEW_NEEDED || status === OmrAnswerStatus.MULTIPLE ? reviewRow : undefined;

  if (compact) {
    return (
      <tr id={`omr-question-${question.no}`} style={rowStyle}>
        <Td>{question.no}</Td>
        <Td>{studentAnswer || "-"}</Td>
        <Td>{recognized?.recognizedAnswer || "-"}</Td>
        <Td><AnswerInput name={`student-${question.no}`} question={question} defaultValue={studentAnswer} /></Td>
        <Td>{finalAnswer || studentAnswer || "-"}</Td>
        <Td><AnswerInput name={`correct-${question.no}`} question={question} defaultValue={correctAnswer} /></Td>
        <Td><span style={ox === "O" ? correctPill : ox === "X" ? wrongPill : badge}>{ox}</span></Td>
        <Td>{formatConfidence(recognized?.confidence)}</Td>
        <Td>
          <select name={`status-${question.no}`} defaultValue={status} style={miniInput}>
            {answerStatusOptions.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <input name={`score-${question.no}`} type="hidden" value={answerKey?.score ?? 1} />
        </Td>
      </tr>
    );
  }

  return (
    <tr id={`omr-question-${question.no}`} style={rowStyle}>
      <Td>{question.no}</Td>
      <Td>{question.section}</Td>
      <Td>{recognized?.recognizedAnswer || "-"}</Td>
      <Td><AnswerInput name={`student-${question.no}`} question={question} defaultValue={studentAnswer} /></Td>
      <Td>{finalAnswer || "-"}</Td>
      <Td><AnswerInput name={`correct-${question.no}`} question={question} defaultValue={correctAnswer} /></Td>
      <Td>{formatConfidence(recognized?.confidence)}</Td>
      <Td>
        <select name={`status-${question.no}`} defaultValue={status} style={miniInput}>
          {answerStatusOptions.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </Td>
      <Td>{resultItem ? resultStatusText(resultItem.status) : "-"}</Td>
      <Td><input name={`score-${question.no}`} type="number" min={0} defaultValue={answerKey?.score ?? 1} style={scoreInput} /></Td>
    </tr>
  );
}

function AnswerInput({ name, question, defaultValue }: { name: string; question: OmrTemplateQuestion; defaultValue: string }) {
  if (question.kind === "SHORT") return <input name={name} defaultValue={defaultValue} placeholder="숫자" style={miniInput} />;
  return (
    <select name={name} defaultValue={defaultValue} style={miniInput}>
      <option value="">-</option>
      {[1, 2, 3, 4, 5].map((value) => <option key={value} value={String(value)}>{value}</option>)}
    </select>
  );
}

function RightSheet({ title, closeHref, wide = false, children }: { title: string; closeHref: string; wide?: boolean; children: ReactNode }) {
  return (
    <div style={sheetBackdrop}>
      <aside role="dialog" aria-modal="true" aria-label={title} style={{ ...sheet, ...(wide ? wideSheet : {}) }}>
        <div style={sheetHeader}>
          <h2 style={sectionTitle}>{title}</h2>
          <OmrCloseButton href={closeHref} />
        </div>
        <div style={sheetBody}>{children}</div>
      </aside>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div style={miniStat}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function StatusBadge({ children, tone = "gray" }: { children: ReactNode; tone?: Tone }) {
  return <span style={{ ...badge, ...toneStyles[tone] }}>{children}</span>;
}

function uploadNoticeMessage(error?: string, warning?: string, skipped?: string) {
  const skippedCount = Number(skipped || 0);
  if (error === "batch-too-large") {
    return {
      tone: "error" as const,
      message: `선택한 OMR 파일 총 용량이 너무 큽니다. 한 번에 최대 ${OMR_MAX_BATCH_LABEL}까지 가능하니 여러 번 나눠서 업로드해주세요.`,
    };
  }
  if (error === "file-too-large") {
    return {
      tone: "error" as const,
      message: `업로드 가능한 파일이 없습니다. 파일 1개 최대 용량은 ${OMR_MAX_FILE_LABEL}입니다.`,
    };
  }
  if (error === "form") {
    return {
      tone: "error" as const,
      message: "업로드 요청을 읽지 못했습니다. 파일을 다시 선택해서 업로드해주세요.",
    };
  }
  if (warning === "file-too-large") {
    const skippedLabel = skippedCount ? `${skippedCount}개` : "일부";
    return {
      tone: "warning" as const,
      message: `${skippedLabel} 파일은 ${withJosa(OMR_MAX_FILE_LABEL, "을/를")} 초과해서 건너뛰었습니다. 업로드된 파일만 먼저 처리할 수 있습니다.`,
    };
  }
  return null;
}

function Th({ children }: { children: ReactNode }) {
  return <th style={th}>{children}</th>;
}

function Td({ children }: { children: ReactNode }) {
  return <td style={td}>{children}</td>;
}

type Tone = "gray" | "blue" | "green" | "yellow" | "red";
type ExamRecord = ReturnType<typeof makeExamRecord>;

function makeExamRecord(exam: ExamWithUploads, classGroupById: Map<string, ClassGroupLite>) {
  const classGroup = exam.classGroupId ? classGroupById.get(exam.classGroupId) : null;
  const uploads = exam.uploads;
  const totalFiles = uploads.length;
  const matchedCount = uploads.filter((upload) => Boolean(upload.studentId)).length;
  const recognizedCount = uploads.filter((upload) => upload.recognizeStatus === "RECOGNIZED" || upload.recognizeStatus === "REVIEW_NEEDED").length;
  const reviewNeededCount = uploads.filter((upload) =>
    upload.recognizeStatus === "REVIEW_NEEDED" ||
    upload.recognizeStatus === "FAILED" ||
    (upload.recognizedAnswers as Array<{ status: OmrAnswerStatus }>).some((answer) => answer.status === OmrAnswerStatus.REVIEW_NEEDED || answer.status === OmrAnswerStatus.MULTIPLE)
  ).length;
  const gradedUploads = uploads.filter((upload) => upload.results.length > 0 || upload.gradingStatus === "GRADED" || upload.gradingStatus === "GRADED_REVIEW_NEEDED");
  const scores = gradedUploads.map((upload) => upload.results[0]?.totalScore).filter((score): score is number => typeof score === "number");
  const averageScore = scores.length ? Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10 : null;
  const highScore = scores.length ? Math.max(...scores) : null;
  const lowScore = scores.length ? Math.min(...scores) : null;
  const failedCount = uploads.filter((upload) => upload.recognizeStatus === "FAILED").length;
  const status = batchStatus({ totalFiles, matchedCount, reviewNeededCount, gradedCount: gradedUploads.length, failedCount, registeredCount: exam.testScores.length });
  const firstReviewUpload =
    uploads.find((upload) => uploadNeedsReview(upload)) ??
    uploads.find((upload) => !upload.studentId) ??
    uploads.find((upload) => upload.results.length > 0) ??
    uploads[0] ??
    null;

  return {
    id: exam.id,
    title: exam.title,
    subject: exam.subject ?? "",
    classGroupId: exam.classGroupId ?? "",
    classGroupName: classGroup ? [classGroup.name, classGroup.grade].filter(Boolean).join(" / ") : "",
    examDate: exam.examDate ?? "",
    createdAt: exam.createdAt,
    templateType: exam.templateType,
    questionCount: exam.questionCount,
    totalFiles,
    matchedCount,
    recognizedCount,
    reviewNeededCount,
    gradedCount: gradedUploads.length,
    registeredCount: exam.testScores.length,
    averageScore,
    highScore,
    lowScore,
    status,
    firstReviewUploadId: firstReviewUpload?.id ?? "",
  };
}

function omrApplyErrorMessage(error: string, stats: { unmatchedUploadCount: number; missingResultCount: number; duplicateStudentCount: number }) {
  if (error === "missing-test") return "반별 시험에 연결된 OMR 검사만 학생 점수로 적용할 수 있습니다.";
  if (error === "not-ready") return `적용할 수 없습니다. 미매칭 ${stats.unmatchedUploadCount}건, 미채점 ${stats.missingResultCount}건, 중복 ${stats.duplicateStudentCount}건을 확인해주세요.`;
  return "점수 적용 중 확인이 필요합니다.";
}

function uploadNeedsReview(upload: ExamUploadLite) {
  return (
    upload.recognizeStatus === "REVIEW_NEEDED" ||
    upload.recognizeStatus === "FAILED" ||
    (upload.recognizedAnswers as Array<{ status: OmrAnswerStatus }>).some(
      (answer) => answer.status === OmrAnswerStatus.REVIEW_NEEDED || answer.status === OmrAnswerStatus.MULTIPLE
    )
  );
}

function batchStatus(stats: { totalFiles: number; matchedCount: number; reviewNeededCount: number; gradedCount: number; failedCount: number; registeredCount: number }) {
  if (stats.totalFiles === 0) return "WAITING";
  if (stats.failedCount > 0) return "FAILED";
  if (stats.matchedCount < stats.totalFiles) return "NEEDS_MATCH";
  if (stats.reviewNeededCount > 0) return "REVIEW_NEEDED";
  if (stats.registeredCount >= stats.totalFiles) return "REGISTERED";
  if (stats.gradedCount > 0) return "GRADED";
  return "WAITING";
}

function templateLabel(type: OmrTemplateType | string) {
  return getOmrTemplate(type).label;
}

function recordStatusText(status: string) {
  const labels: Record<string, string> = {
    WAITING: "대기",
    NEEDS_MATCH: "매칭 필요",
    REVIEW_NEEDED: "검수 필요",
    GRADED: "일부 채점",
    REGISTERED: "등록 완료",
    FAILED: "실패",
  };
  return labels[status] ?? status;
}

function recordTone(status: string): Tone {
  if (status === "REGISTERED") return "green";
  if (status === "GRADED") return "blue";
  if (status === "REVIEW_NEEDED" || status === "NEEDS_MATCH") return "yellow";
  if (status === "FAILED") return "red";
  return "gray";
}

function matchStatusText(status: string | null | undefined) {
  const labels: Record<string, string> = {
    MATCHED: "매칭 완료",
    MULTIPLE_MATCHES: "중복 매칭",
    [DUPLICATE_STUDENT_MATCH_STATUS]: "중복 매칭",
    NOT_FOUND: "학생 없음",
    NEEDS_PHONE: "전화번호 확인 필요",
    MANUAL: "수동 매칭 완료",
    MANUAL_MATCHED: "수동 매칭 완료",
  };
  return labels[status ?? ""] ?? "확인 필요";
}

function matchTone(status: string | null | undefined): Tone {
  if (status === "MATCHED" || status === "MANUAL" || status === "MANUAL_MATCHED") return "green";
  if (status === "MULTIPLE_MATCHES" || status === DUPLICATE_STUDENT_MATCH_STATUS || status === "NEEDS_PHONE") return "yellow";
  if (status === "NOT_FOUND") return "red";
  return "gray";
}

function phoneRecognizeStatusText(status: string | null | undefined) {
  const labels: Record<string, string> = {
    WAITING: "전화번호 인식 대기",
    OK: "수험번호란 자동 인식",
    LOW_CONFIDENCE: "전화번호 검수 필요",
    FAILED: "전화번호 인식 실패",
    MANUAL: "수동 입력",
  };
  return labels[status ?? ""] ?? "전화번호 확인 필요";
}

function recognizeStatusText(status: string) {
  const labels: Record<string, string> = {
    WAITING: "대기",
    RECOGNIZING: "인식 중",
    RECOGNIZED: "인식 완료",
    REVIEW_NEEDED: "검수 필요",
    FAILED: "실패",
  };
  return labels[status] ?? status;
}

function recognizeTone(status: string): Tone {
  if (status === "RECOGNIZED") return "green";
  if (status === "RECOGNIZING") return "blue";
  if (status === "REVIEW_NEEDED" || status === "WAITING") return "yellow";
  if (status === "FAILED") return "red";
  return "gray";
}

function resultStatusText(status: ExamResultStatus) {
  if (status === ExamResultStatus.CORRECT) return "정답";
  if (status === ExamResultStatus.WRONG) return "오답";
  if (status === ExamResultStatus.BLANK) return "미응답";
  if (status === ExamResultStatus.MULTIPLE) return "중복 마킹";
  return "검수 필요";
}

function resultRowStyle(status: ExamResultStatus): CSSProperties | undefined {
  if (status === ExamResultStatus.CORRECT) return { background: "var(--asc-success-soft)" };
  if (status === ExamResultStatus.WRONG) return { background: "var(--asc-danger-soft)" };
  if (status === ExamResultStatus.REVIEW_NEEDED || status === ExamResultStatus.MULTIPLE) return { background: "var(--asc-warning-soft)" };
  return undefined;
}

function formatPhoneLast8(value: string | null | undefined) {
  if (!value) return "-";
  const digits = value.replace(/\D/g, "").slice(-8);
  if (digits.length !== 8) return value;
  return `${digits.slice(0, 4)}-${digits.slice(4)}`;
}

function formatDate(value: Date | string | null) {
  if (!value) return "-";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function formatBytes(size: number) {
  if (size < 1024) return `${size}B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)}KB`;
  return `${(size / 1024 / 1024).toFixed(1)}MB`;
}

function formatConfidence(value: number | null | undefined) {
  if (value === null || value === undefined) return "-";
  return `${Math.round(value * 100)}%`;
}

function formatScoreMetric(value: number | null | undefined) {
  if (value === null || value === undefined) return "-";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function studentLabel(student: StudentOption | StudentBrief) {
  return [student.name, student.schoolName, student.grade].filter(Boolean).join(" / ");
}

const page: CSSProperties = { minHeight: "100vh", background: "var(--asc-bg-subtle)", color: "var(--asc-text)" };
const container: CSSProperties = { width: "100%", maxWidth: "none", margin: 0, padding: 12, display: "flex", flexDirection: "column", gap: 10 };
const topBar: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", background: "transparent", border: 0, borderRadius: 0, padding: "0 2px 2px", boxShadow: "none" };
const workflowPanel: CSSProperties = { background: "var(--asc-surface)", border: surfaceBorder, borderRadius: "var(--asc-radius-lg)", padding: 0, display: "grid", boxShadow: "var(--asc-shadow-sm)", overflow: "hidden" };
const workflowDetails: CSSProperties = { display: "grid" };
const workflowSummary: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(260px, .5fr) minmax(520px, 1fr)", gap: 12, alignItems: "center", padding: "9px 10px", cursor: "default" };
const workflowSummaryMain: CSSProperties = { display: "grid", gap: 2, minWidth: 0 };
const workflowStepLine: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(6, minmax(116px, 1fr))", gap: 6, overflowX: "auto", paddingBottom: 1 };
const workflowStepChip: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", color: "var(--asc-text-muted)", padding: "6px 8px", fontSize: 12, fontWeight: 900, whiteSpace: "nowrap", textAlign: "center" };
const workflowStepChipActive: CSSProperties = { background: "var(--asc-primary-soft)", color: "var(--asc-primary-hover)", boxShadow: "inset 0 -2px 0 var(--asc-primary)" };
const workflowStepChipComplete: CSSProperties = { background: "var(--asc-success-soft)", color: "var(--asc-success)" };
const workflowEmptyState: CSSProperties = { display: "none" };
const summaryCard: CSSProperties = { display: "none" };
const summaryTitle: CSSProperties = { margin: "2px 0 5px", fontSize: 18, fontWeight: 950 };
const summaryMetaGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(3, minmax(120px, 1fr))", gap: 6 };
const summaryItem: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", padding: "7px 8px", display: "grid", gap: 2, fontSize: 12 };
const workflowGrid: CSSProperties = { display: "none" };
const stageCard: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", padding: 8, display: "grid", gridTemplateRows: "auto auto 1fr", gap: 5, minHeight: 112 };
const stageCardActive: CSSProperties = { background: "var(--asc-primary-soft)", boxShadow: "inset 0 3px 0 var(--asc-primary)" };
const stageCardComplete: CSSProperties = { background: "var(--asc-success-soft)" };
const stageHeader: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" };
const stageTitle: CSSProperties = { margin: 0, fontSize: 15, fontWeight: 950 };
const stageBody: CSSProperties = { display: "grid", alignContent: "start", gap: 6, minWidth: 0 };
const stageMainText: CSSProperties = { margin: 0, color: "var(--asc-text)", fontSize: 14, fontWeight: 950 };
const warningText: CSSProperties = { margin: 0, color: "var(--asc-warning-text)", fontSize: 13, fontWeight: 800 };
const workflowActionRow: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" };
const resultMetricGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 5 };
const wrongQuestionList: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 5 };
const wrongQuestionPill: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-danger-soft)", color: "var(--asc-danger)", padding: "4px 7px", fontSize: 12, fontWeight: 900 };
const remedialList: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 5 };
const remedialPill: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-warning-soft)", color: "var(--asc-warning-text)", padding: "4px 7px", fontSize: 12, fontWeight: 900 };
const eyebrow: CSSProperties = { margin: 0, color: "var(--asc-primary)", fontSize: 12, fontWeight: 950 };
const filterBar: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(220px, 1fr) 150px 150px 150px 150px 100px auto auto", gap: 6, background: "var(--asc-surface)", border: surfaceBorder, borderRadius: "var(--asc-radius-lg)", padding: 8, boxShadow: "var(--asc-shadow-sm)" };
const filterInput: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", padding: "7px 8px", minWidth: 0, color: "var(--asc-text)", fontSize: 13 };
const filterSelect: CSSProperties = { ...filterInput };
const card: CSSProperties = { background: "var(--asc-surface)", border: surfaceBorder, borderRadius: "var(--asc-radius-lg)", padding: 10, boxShadow: "var(--asc-shadow-sm)" };
const sectionHead: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", marginBottom: 8 };
const sectionTitle: CSSProperties = { margin: 0, fontSize: 16, fontWeight: 950 };
const muted: CSSProperties = { margin: 0, color: "var(--asc-text-muted)", fontSize: 13 };
const tableWrap: CSSProperties = { overflow: "auto", border: surfaceBorder, borderRadius: "var(--asc-radius-lg)", boxShadow: "var(--asc-shadow-sm)", background: "var(--asc-surface)" };
const table: CSSProperties = { width: "100%", borderCollapse: "collapse", fontSize: 13 };
const th: CSSProperties = { textAlign: "left", padding: "8px 10px", background: "var(--asc-bg-subtle)", borderBottom: "1px solid var(--asc-row-divider)", color: "var(--asc-text-subtle)", fontSize: 12, fontWeight: 900, whiteSpace: "nowrap" };
const td: CSSProperties = { padding: "8px 10px", borderBottom: "1px solid var(--asc-row-divider)", verticalAlign: "top", whiteSpace: "nowrap" };
const subText: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 12, marginTop: 3 };
const dangerSubText: CSSProperties = { ...subText, color: "var(--asc-danger)", fontWeight: 800 };
const emptyCell: CSSProperties = { padding: 20, textAlign: "center", color: "var(--asc-text-muted)" };
const listPaginationWrap: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, paddingTop: 8, flexWrap: "wrap" };
const pageCountText: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 12, fontWeight: 850 };
const resultButton: CSSProperties = { color: "var(--asc-primary-hover)", fontWeight: 950, textDecoration: "none" };
const actionLinks: CSSProperties = { display: "inline-flex", gap: 8, alignItems: "center", whiteSpace: "nowrap" };
const inlineDeleteForm: CSSProperties = { margin: 0 };
const smallButton: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-primary)", color: "#fff", padding: "8px 10px", fontWeight: 900, cursor: "pointer", textDecoration: "none" };
const lightButton: CSSProperties = { ...smallButton, background: "var(--asc-bg-subtle)", color: "var(--asc-text)", textAlign: "center" };
const primaryButton: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-primary)", color: "#fff", padding: "9px 11px", fontWeight: 900, cursor: "pointer" };
const secondaryButton: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-primary-soft)", color: "var(--asc-primary-deep)", padding: "8px 10px", fontWeight: 900, cursor: "pointer" };
const dangerButton: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-danger-soft)", color: "var(--asc-danger)", padding: "8px 10px", fontWeight: 900, cursor: "pointer" };
const warningButton: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-warning-soft)", color: "var(--asc-warning-text)", padding: "8px 10px", fontWeight: 900, cursor: "pointer" };
const rowCheckbox: CSSProperties = { width: 16, height: 16, margin: 0, verticalAlign: "middle" };
const badge: CSSProperties = { display: "inline-flex", alignItems: "center", borderRadius: "var(--asc-radius-md)", borderWidth: 1, borderStyle: "solid", borderColor: "transparent", padding: "3px 7px", background: "var(--asc-bg-subtle)", color: "var(--asc-text-subtle)", fontWeight: 900, fontSize: 12 };
const toneStyles: Record<Tone, CSSProperties> = {
  gray: { borderColor: "transparent", background: "var(--asc-bg-subtle)", color: "var(--asc-text-subtle)" },
  blue: { borderColor: "transparent", background: "var(--asc-info-soft)", color: "var(--asc-info)" },
  green: { borderColor: "transparent", background: "var(--asc-success-soft)", color: "var(--asc-success)" },
  yellow: { borderColor: "transparent", background: "var(--asc-warning-soft)", color: "var(--asc-warning-text)" },
  red: { borderColor: "transparent", background: "var(--asc-danger-soft)", color: "var(--asc-danger)" },
};
const detailGrid: CSSProperties = { display: "grid", gap: 12 };
const miniStats: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(5, minmax(120px, 1fr))", gap: 8 };
const applyPanel: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-lg)", background: "var(--asc-bg-subtle)", padding: 10, display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", marginTop: 8, flexWrap: "wrap" };
const applyPanelSummary: CSSProperties = { display: "grid", gap: 4, color: "var(--asc-text)", fontSize: 13 };
const applyForm: CSSProperties = { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" };
const overwriteCheck: CSSProperties = { display: "inline-flex", gap: 6, alignItems: "center", color: "var(--asc-text)", fontSize: 13, fontWeight: 800 };
const successText: CSSProperties = { margin: 0, color: "var(--asc-success)", fontSize: 13, fontWeight: 800 };
const miniStat: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", padding: 9, display: "flex", flexDirection: "column", gap: 4 };
const inlineForm: CSSProperties = { display: "inline-flex", gap: 6, alignItems: "center" };
const miniDetails: CSSProperties = { marginTop: 5, color: "var(--asc-text-muted)" };
const miniStack: CSSProperties = { display: "grid", gridTemplateColumns: "110px minmax(130px, 1fr) auto", gap: 5, marginTop: 6 };
const miniInput: CSSProperties = { border: "1px solid var(--asc-border-subtle)", borderRadius: "var(--asc-radius-md)", background: "var(--asc-surface)", color: "var(--asc-text)", padding: "6px 7px", minWidth: 0, fontSize: 12, boxShadow: "var(--asc-shadow-sm)" };
const tinyButton: CSSProperties = { ...smallButton, padding: "6px 8px", fontSize: 12 };
const dangerText: CSSProperties = { color: "var(--asc-danger)", fontWeight: 800 };
const sheetBackdrop: CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 40,
  background: "rgba(15,23,42,.42)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 16,
  overflow: "auto",
};
const sheet: CSSProperties = {
  width: "min(760px, calc(100vw - 32px))",
  maxHeight: "calc(100vh - 32px)",
  background: "var(--asc-surface)",
  border: "1px solid transparent",
  borderRadius: "var(--asc-radius-lg)",
  boxShadow: "var(--asc-shadow-modal)",
  overflow: "hidden",
  display: "grid",
  gridTemplateRows: "auto minmax(0, 1fr)",
};
const wideSheet: CSSProperties = { width: "min(1500px, calc(100vw - 40px))" };
const sheetHeader: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, background: "var(--asc-surface)", padding: "12px 14px", borderBottom: "1px solid var(--asc-border-subtle)" };
const sheetBody: CSSProperties = { padding: 12, overflow: "auto", minHeight: 0 };
const sheetSection: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-lg)", background: "var(--asc-bg-subtle)", padding: 10, marginBottom: 10 };
const sheetTitle: CSSProperties = { margin: "0 0 10px", fontSize: 16, fontWeight: 950 };
const stack: CSSProperties = { display: "grid", gap: 9 };
const input: CSSProperties = { width: "100%", boxSizing: "border-box", border: surfaceBorder, borderRadius: "var(--asc-radius-md)", background: "var(--asc-surface)", color: "var(--asc-text)", padding: "8px 9px", minWidth: 0, fontSize: 13, boxShadow: "var(--asc-shadow-sm)" };
const twoCols: CSSProperties = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 };
const sheetSubtleBox: CSSProperties = { display: "grid", gap: 3, border: surfaceBorder, borderRadius: "var(--asc-radius-md)", background: "var(--asc-surface)", padding: 9, color: "var(--asc-text)", fontSize: 13 };
const testChoiceMeta: CSSProperties = { margin: "3px 0 0", color: "var(--asc-text-muted)", fontSize: 12 };
const testSetupCallout: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", padding: 10, color: "var(--asc-text)", fontSize: 13 };
const testSetupCopy: CSSProperties = { display: "grid", gap: 4, minWidth: 0, color: "var(--asc-text)" };
const omrCreateForm: CSSProperties = { display: "grid", gap: 10, border: surfaceBorder, borderRadius: "var(--asc-radius-md)", background: "var(--asc-surface)", padding: 10 };
const omrCreateSettingsGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 };
const omrCreateFieldLabel: CSSProperties = { display: "grid", gap: 4, color: "var(--asc-text-muted)", fontSize: 12 };
const studentReviewGrid: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "220px minmax(320px, .9fr) minmax(360px, 1.1fr)",
  gap: 10,
  alignItems: "stretch",
  height: "min(700px, calc(100vh - 176px))",
  minHeight: 380,
};
const reviewStudentPane: CSSProperties = { ...card, display: "grid", gridTemplateRows: "auto auto 1fr", minHeight: 0 };
const reviewPreviewPane: CSSProperties = { ...card, minWidth: 0, minHeight: 0 };
const reviewAnswerPane: CSSProperties = { display: "grid", gridTemplateRows: "auto auto 1fr", gap: 10, minWidth: 0, minHeight: 0 };
const studentNavButtons: CSSProperties = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 8 };
const disabledNav: CSSProperties = { ...secondaryButton, opacity: .45, textAlign: "center", cursor: "default" };
const reviewStudentList: CSSProperties = { display: "grid", gap: 6, overflow: "auto", paddingRight: 2 };
const reviewStudentItem: CSSProperties = { borderWidth: 1, borderStyle: "solid", borderColor: "transparent", borderRadius: "var(--asc-radius-md)", padding: 9, textDecoration: "none", color: "var(--asc-text)", background: "var(--asc-bg-subtle)", display: "grid", gap: 3 };
const reviewStudentSelected: CSSProperties = { borderColor: "var(--asc-primary)", boxShadow: "inset 3px 0 0 var(--asc-primary)", background: "var(--asc-primary-soft)" };
const reviewStudentNeedsReview: CSSProperties = { background: "var(--asc-warning-soft)" };
const reviewStudentName: CSSProperties = { fontSize: 13, fontWeight: 950 };
const reviewStudentMeta: CSSProperties = { fontSize: 12, color: "var(--asc-text-muted)", fontWeight: 800 };
const compactPanel: CSSProperties = { ...card, padding: 10 };
const lowQuestionList: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 6, maxHeight: 96, overflow: "auto" };
const lowQuestionItem: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 6, border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-warning-soft)", color: "var(--asc-warning-text)", padding: "5px 8px", textDecoration: "none", fontSize: 12, fontWeight: 900 };
const reviewInlineForms: CSSProperties = { display: "grid", gap: 6, marginTop: 8 };
const reviewInlineForm: CSSProperties = { display: "grid", gridTemplateColumns: "1fr 1.2fr auto", gap: 6, alignItems: "center" };
const answerReviewForm: CSSProperties = { ...card, display: "grid", gap: 8, minHeight: 0 };
const reviewTableWrap: CSSProperties = { ...tableWrap, maxHeight: "calc(100vh - 400px)", minHeight: 240 };
const reviewFooter: CSSProperties = { display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 8, alignItems: "center" };
const correctPill: CSSProperties = { ...badge, background: "var(--asc-success-soft)", color: "var(--asc-success)" };
const wrongPill: CSSProperties = { ...badge, background: "var(--asc-danger-soft)", color: "var(--asc-danger)" };
const emptyBox: CSSProperties = { border: "1px dashed var(--asc-border-subtle)", borderRadius: "var(--asc-radius-lg)", padding: 16, textAlign: "center", color: "var(--asc-text-muted)", background: "var(--asc-bg-subtle)" };
const divider: CSSProperties = { height: 1, background: "var(--asc-border-subtle)", margin: "10px 0" };
const smallTitle: CSSProperties = { margin: "0 0 10px", fontSize: 15, fontWeight: 950 };
const answerGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(5, minmax(120px, 1fr))", gap: 6, maxHeight: 260, overflow: "auto", padding: 4 };
const answerCell: CSSProperties = { display: "grid", gridTemplateColumns: "28px 1fr 54px", gap: 5, alignItems: "center", border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", padding: 6, fontSize: 12 };
const scoreInput: CSSProperties = { ...miniInput, width: 52 };
const typeManagerGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10, minHeight: 420 };
const typeManagerColumn: CSSProperties = { borderRadius: "var(--asc-radius-lg)", background: "var(--asc-surface)", padding: 10, display: "grid", gridTemplateRows: "auto 1fr auto", gap: 8, minWidth: 0, boxShadow: "var(--asc-shadow-sm)" };
const typeManagerTitle: CSSProperties = { margin: 0, fontSize: 14, fontWeight: 950 };
const typeManagerList: CSSProperties = { display: "grid", alignContent: "start", gap: 6, overflow: "auto", minHeight: 0 };
const typeManagerItem: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", color: "var(--asc-text)", padding: "7px 8px", fontSize: 12, fontWeight: 850, textDecoration: "none", minHeight: 32 };
const typeManagerItemLink: CSSProperties = { minWidth: 0, flex: "1 1 auto", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "inherit", textDecoration: "none" };
const typeManagerSelectedItem: CSSProperties = { background: "var(--asc-primary-soft)", color: "var(--asc-primary-deep)", boxShadow: "inset 3px 0 0 var(--asc-primary)" };
const typeManagerContext: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 12, fontWeight: 900, padding: "0 2px 2px" };
const typeDeleteForm: CSSProperties = { margin: 0, flex: "0 0 auto" };
const typeDeleteButton: CSSProperties = { width: 24, height: 24, display: "inline-grid", placeItems: "center", border: 0, borderRadius: "var(--asc-radius-sm)", background: "transparent", color: "var(--asc-text-muted)", padding: 0, cursor: "pointer", fontSize: 14, lineHeight: 1 };
const typeGroup: CSSProperties = { display: "grid", gap: 5, borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", padding: 8, fontSize: 12 };
const typeCreateForm: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(0, 1fr) 32px", gap: 5, alignItems: "center" };
const reviewRow: CSSProperties = { background: "var(--asc-warning-soft)" };
