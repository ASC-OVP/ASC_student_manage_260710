"use client";

import { useEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type KeyboardEvent } from "react";
import { createMessageTemplateAction } from "@/features/messages/actions/messageActions";
import type { MessageClassGroupOption, MessageExamOption } from "@/features/messages/components/MessageComposer";
import { renderMessageTemplate } from "@/lib/sms/renderTemplate";
import { messageCategories, messageTargetTypes, type TemplateContext } from "@/lib/sms/types";

const defaultBody = "[ASC학원]\n{{studentName}} 학생 보호자님, ";

const variableGroups = [
  ["이름", ["studentName", "studentNameFull", "studentNameShort", "studentNameShortYi", "studentNameShortVocative", "parentName", "parentNameSubject", "parentNameTopic"]],
  ["수업", ["className", "lessonName", "lessonRound", "lessonDate", "attendanceStatus", "assignmentName", "assignmentStatus"]],
  ["시험 1", ["currentExamName", "currentExamDate", "currentScore", "currentMaxScore", "currentAverageScore", "currentMedianScore", "currentHighestScore", "currentParticipantCount", "currentTotalStudentCount", "currentRank", "currentCorrectCount", "currentWrongCount", "currentBlankCount", "currentWrongQuestions", "currentWeakType", "currentFeedback", "currentRemedialReason"]],
  ["시험 2", ["previousExamName", "previousExamDate", "previousScore", "previousMaxScore", "previousAverageScore", "previousMedianScore", "previousHighestScore", "previousParticipantCount", "previousTotalStudentCount", "previousRank", "previousCorrectCount", "previousWrongCount", "previousBlankCount", "previousWrongQuestions", "previousWeakType", "previousFeedback", "previousRemedialReason"]],
  ["기타", ["reportName", "academyName", "academyPhone"]],
] as const;

const contextFields = [
  ["attendanceStatus", "출결 상태"],
  ["assignmentName", "과제명"],
  ["assignmentStatus", "과제 상태"],
  ["feedback", "피드백"],
  ["reportName", "리포트명"],
  ["academyPhone", "학원 전화"],
] as const;

type ContextKey = (typeof contextFields)[number][0];
type Props = { classGroups: MessageClassGroupOption[]; exams: MessageExamOption[] };

const variableLabels: Record<string, string> = {
  studentName: "학생명",
  studentNameFull: "전체 이름",
  studentNameShort: "두글자 이름",
  studentNameShortYi: "두글자 이름(이)",
  studentNameShortVocative: "두글자 이름(아/야)",
  parentName: "학부모명",
  parentNameSubject: "학부모명(은/는)",
  parentNameTopic: "학부모명(이/가)",
  className: "강의명",
  lessonName: "강의명",
  lessonRound: "차시명",
  lessonDate: "차시일",
  attendanceStatus: "출결 상태",
  assignmentName: "과제명",
  assignmentStatus: "과제 상태",
  reportName: "리포트명",
  academyName: "학원명",
  academyPhone: "학원 전화",
  feedback: "피드백",
};

for (const [prefix, label] of [["current", "시험 1"], ["previous", "시험 2"]] as const) {
  Object.assign(variableLabels, {
    [`${prefix}ExamName`]: `${label} 시험명`,
    [`${prefix}ExamDate`]: `${label} 시험일`,
    [`${prefix}Score`]: `${label} 점수`,
    [`${prefix}MaxScore`]: `${label} 만점`,
    [`${prefix}AverageScore`]: `${label} 평균`,
    [`${prefix}MedianScore`]: `${label} 중간값`,
    [`${prefix}HighestScore`]: `${label} 최고점`,
    [`${prefix}ParticipantCount`]: `${label} 응시자 수`,
    [`${prefix}TotalStudentCount`]: `${label} 전체 학생 수`,
    [`${prefix}Rank`]: `${label} 석차`,
    [`${prefix}CorrectCount`]: `${label} 정답 수`,
    [`${prefix}WrongCount`]: `${label} 오답 수`,
    [`${prefix}BlankCount`]: `${label} 미응답 수`,
    [`${prefix}WrongQuestions`]: `${label} 오답 문항`,
    [`${prefix}WeakType`]: `${label} 취약 유형`,
    [`${prefix}Feedback`]: `${label} 피드백`,
    [`${prefix}RemedialReason`]: `${label} 보강 사유`,
  });
}

export default function MessageTemplateCreateModal({ classGroups, exams }: Props) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState(defaultBody);
  const [context, setContext] = useState<Record<ContextKey, string>>({} as Record<ContextKey, string>);
  const [classGroupId, setClassGroupId] = useState("");
  const [lessonId, setLessonId] = useState("");
  const [currentExamId, setCurrentExamId] = useState("");
  const [previousExamId, setPreviousExamId] = useState("");
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastRenderedBodyRef = useRef("");
  const selectedClassGroup = classGroups.find((classGroup) => classGroup.id === classGroupId) ?? null;
  const selectedLesson = selectedClassGroup?.lessons?.find((lesson) => lesson.id === lessonId) ?? null;
  const selectedCurrentExam = exams.find((exam) => exam.id === currentExamId) ?? null;
  const selectedPreviousExam = exams.find((exam) => exam.id === previousExamId) ?? null;
  const filteredExams = exams.filter((exam) => !classGroupId || !exam.classGroupId || exam.classGroupId === classGroupId);
  const previewContext: TemplateContext = {
    ...sampleBaseContext,
    ...context,
    className: selectedClassGroup?.name || sampleBaseContext.className,
    lessonName: selectedClassGroup?.name || sampleBaseContext.lessonName,
    lessonRound: selectedLesson?.title || sampleBaseContext.lessonRound,
    lessonDate: selectedLesson?.lessonDate || sampleBaseContext.lessonDate,
    academyName: "ASC학원",
    academyPhone: context.academyPhone || "02-0000-0000",
    reportName: context.reportName || "주간 학습 리포트",
    feedback: context.feedback || "오답 문항을 다시 풀어보면 좋겠습니다.",
    ...examPreviewData(selectedCurrentExam, "current"),
    ...examPreviewData(selectedPreviousExam, "previous", 82),
  };
  const preview = renderMessageTemplate(body, previewContext);

  useEffect(() => {
    if (!open) return;
    const editor = editorRef.current;
    if (!editor) return;
    if (document.activeElement === editor && lastRenderedBodyRef.current !== "") return;
    renderTokenEditor(editor, body);
    lastRenderedBodyRef.current = body;
  }, [body, open]);

  const insertVariable = (variable: string) => {
    const editor = editorRef.current;
    if (!editor) return setBody((current) => `${current}{{${variable}}}`);
    editor.focus();
    insertVariableToken(editor, variable);
    syncBodyFromEditor(editor);
  };
  const syncBodyFromEditor = (editor = editorRef.current) => {
    if (!editor) return;
    const nextBody = serializeTokenEditor(editor);
    lastRenderedBodyRef.current = nextBody;
    setBody(nextBody);
  };
  const handleEditorKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    insertPlainTextIntoEditor("\n");
    syncBodyFromEditor();
  };
  const handleEditorPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    insertPlainTextIntoEditor(event.clipboardData.getData("text/plain"));
    syncBodyFromEditor();
  };
  const updateContext = (key: ContextKey, value: string) => {
    setContext((current) => ({ ...current, [key]: value }));
  };
  const selectClassGroup = (id: string) => {
    setClassGroupId(id);
    setLessonId("");
    setCurrentExamId("");
    setPreviousExamId("");
  };

  return (
    <>
      <button type="button" style={primaryButton} onClick={() => setOpen(true)}>템플릿 생성</button>
      {open && (
        <div style={modalBackdrop} role="presentation">
          <form action={createMessageTemplateAction} style={modal} role="dialog" aria-modal="true" aria-label="템플릿 생성">
            <div style={modalHead}>
              <h3 style={modalTitle}>템플릿 생성</h3>
              <button type="button" style={ghostButton} onClick={() => setOpen(false)}>닫기</button>
            </div>
            <div style={formGrid}>
              <input name="name" placeholder="템플릿명" required style={input} />
              <input name="title" placeholder="발송 제목" style={input} />
              <select name="category" defaultValue="ATTENDANCE" style={input}>
                {messageCategories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
              </select>
              <select name="targetType" defaultValue="GUARDIAN" style={input}>
                {messageTargetTypes.map((targetType) => <option key={targetType.value} value={targetType.value}>{targetType.label}</option>)}
              </select>
              <label style={checkLabel}><input type="checkbox" name="isActive" defaultChecked /> 사용</label>
              <label style={checkLabel}><input type="checkbox" name="isMarketing" /> 광고</label>
            </div>
            <input type="hidden" name="body" value={body} />
            <div ref={editorRef} contentEditable suppressContentEditableWarning role="textbox" aria-label="템플릿 본문" style={tokenEditor} onInput={() => syncBodyFromEditor()} onKeyDown={handleEditorKeyDown} onPaste={handleEditorPaste} />
            <div style={variableBox}>
              {variableGroups.map(([group, items]) => (
                <div key={group} style={chipLine}>
                  <b>{group}</b>
                  {items.map((item) => <button key={item} type="button" style={chipForVariable(item)} title={`{{${item}}}`} onClick={() => insertVariable(item)}>{variableLabels[item]}</button>)}
                </div>
              ))}
            </div>
            <details style={contextPanel}>
              <summary style={contextSummary}>미리보기 기준</summary>
              <div style={contextGrid}>
                <label style={field}><span>강의 선택</span><select value={classGroupId} onChange={(event) => selectClassGroup(event.target.value)} style={input}><option value="">선택 안 함</option>{classGroups.map((classGroup) => <option key={classGroup.id} value={classGroup.id}>{classGroup.name}</option>)}</select></label>
                <label style={field}><span>차시 선택</span><select value={lessonId} onChange={(event) => setLessonId(event.target.value)} style={input} disabled={!selectedClassGroup}><option value="">차시 선택 안 함</option>{selectedClassGroup?.lessons?.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}{lesson.lessonDate ? ` · ${lesson.lessonDate}` : ""}</option>)}</select></label>
                <label style={field}><span>시험 1 선택</span><select value={currentExamId} onChange={(event) => setCurrentExamId(event.target.value)} style={input}><option value="">시험 선택 안 함</option>{filteredExams.map((exam) => <option key={exam.id} value={exam.id}>{exam.title}{exam.examDate ? ` · ${exam.examDate}` : ""}</option>)}</select></label>
                <label style={field}><span>시험 2 선택</span><select value={previousExamId} onChange={(event) => setPreviousExamId(event.target.value)} style={input}><option value="">시험 선택 안 함</option>{filteredExams.map((exam) => <option key={exam.id} value={exam.id}>{exam.title}{exam.examDate ? ` · ${exam.examDate}` : ""}</option>)}</select></label>
              </div>
              <div style={contextGrid}>{contextFields.map(([key, label]) => <label key={key} style={field}><span>{label}</span><input value={context[key] ?? ""} onChange={(event) => updateContext(key, event.target.value)} placeholder={`${label} 미리보기 값`} style={input} /></label>)}</div>
            </details>
            <div style={previewBox}>
              <b>미리보기</b>
              <p>{preview.text || "본문을 입력하면 미리보기가 표시됩니다."}</p>
              <small>{preview.length}자 / {preview.messageKind} 예상</small>
              {preview.unknownVariables.length > 0 && <small style={warningText}>알 수 없는 태그: {preview.unknownVariables.join(", ")}</small>}
            </div>
            <div style={modalActions}>
              <button type="button" style={ghostButton} onClick={() => setOpen(false)}>취소</button>
              <button style={primaryButton}>생성</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

const sampleBaseContext: TemplateContext = {
  studentName: "김하늘",
  studentNameFull: "김하늘",
  studentNameShort: "하늘",
  studentNameShortYi: "하늘이",
  studentNameShortVocative: "하늘아",
  parentName: "김하늘 보호자",
  parentNameSubject: "김하늘 보호자님은",
  parentNameTopic: "김하늘 보호자님이",
  className: "미친반",
  lessonName: "미친반",
  lessonRound: "4차시",
  lessonDate: "2026-07-09",
  attendanceStatus: "출석",
  assignmentName: "오답 노트",
  assignmentStatus: "제출",
  reportName: "주간 학습 리포트",
  academyName: "ASC학원",
  academyPhone: "02-0000-0000",
};

const tokenPattern = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g;

function examPreviewData(exam: MessageExamOption | null, prefix: "current" | "previous", fallbackScore = 87): TemplateContext {
  const stat = examStats(exam);
  const result = exam?.results?.[0];
  const score = result?.totalScore ?? fallbackScore;
  const maxScore = result?.maxScore || exam?.totalScore || 100;
  const correctCount = result?.correctCount ?? Math.max(0, Math.round((Number(score) / Number(maxScore)) * 20));
  const wrongCount = result?.wrongCount ?? Math.max(0, 20 - correctCount - 1);
  const blankCount = result?.blankCount ?? 1;
  const label = prefix === "current" ? "4차시 단원 시험" : "2차시 정기 테스트";
  const date = prefix === "current" ? "2026-07-09" : "2026-07-05";

  return {
    [`${prefix}ExamName`]: exam?.title || label,
    [`${prefix}ExamDate`]: exam?.examDate || date,
    [`${prefix}Score`]: score,
    [`${prefix}MaxScore`]: maxScore,
    [`${prefix}AverageScore`]: stat.average ?? (prefix === "current" ? "76.5" : "72.8"),
    [`${prefix}MedianScore`]: stat.median ?? (prefix === "current" ? "78" : "74"),
    [`${prefix}HighestScore`]: stat.highest ?? (prefix === "current" ? "98" : "96"),
    [`${prefix}ParticipantCount`]: stat.participantCount || 24,
    [`${prefix}TotalStudentCount`]: stat.totalStudentCount || 30,
    [`${prefix}Rank`]: 3,
    [`${prefix}CorrectCount`]: correctCount,
    [`${prefix}WrongCount`]: wrongCount,
    [`${prefix}BlankCount`]: blankCount,
    [`${prefix}WrongQuestions`]: "3, 8, 15",
    [`${prefix}WeakType`]: "함수의 활용",
    [`${prefix}Feedback`]: "오답 문항을 다시 풀어보면 좋겠습니다.",
    [`${prefix}RemedialReason`]: "오답률 40% 이상",
    ...(prefix === "current"
      ? { examName: exam?.title || label, examDate: exam?.examDate || date, score, maxScore }
      : {}),
  };
}

function examStats(exam: MessageExamOption | null) {
  const scores = exam?.results?.map((result) => result.totalScore).filter((score): score is number => Number.isFinite(score)) ?? [];
  if (scores.length === 0) return { average: null, median: null, highest: null, participantCount: 0, totalStudentCount: 0 };
  const sorted = [...scores].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
  const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  return {
    average: average.toFixed(1),
    median: Number.isInteger(median) ? String(median) : median.toFixed(1),
    highest: Math.max(...scores),
    participantCount: scores.length,
    totalStudentCount: scores.length,
  };
}

function variableLabel(variable: string) {
  return variableLabels[variable] ?? variable;
}

function renderTokenEditor(editor: HTMLDivElement, value: string) {
  editor.replaceChildren();
  let cursor = 0;
  for (const match of value.matchAll(tokenPattern)) {
    appendTextNodes(editor, value.slice(cursor, match.index));
    editor.appendChild(createTokenElement(match[1] ?? ""));
    cursor = (match.index ?? 0) + match[0].length;
  }
  appendTextNodes(editor, value.slice(cursor));
}

function appendTextNodes(parent: Node, text: string) {
  const parts = text.split("\n");
  parts.forEach((part, index) => {
    if (index > 0) parent.appendChild(document.createElement("br"));
    if (part) parent.appendChild(document.createTextNode(part));
  });
}

function createTokenElement(variable: string) {
  const token = document.createElement("span");
  const theme = tokenThemeForVariable(variable);
  token.dataset.variable = variable;
  token.contentEditable = "false";
  token.textContent = variableLabel(variable);
  token.title = `{{${variable}}}`;
  token.style.display = "inline-flex";
  token.style.alignItems = "center";
  token.style.minHeight = "22px";
  token.style.margin = "0 2px";
  token.style.padding = "2px 7px";
  token.style.borderRadius = "var(--asc-radius-md)";
  token.style.background = theme.background;
  token.style.color = theme.color;
  token.style.fontWeight = "900";
  token.style.verticalAlign = "baseline";
  return token;
}

function serializeTokenEditor(editor: HTMLDivElement) {
  return Array.from(editor.childNodes).map(serializeTokenNode).join("").replace(/\u00a0/g, " ");
}

function serializeTokenNode(node: ChildNode): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (!(node instanceof HTMLElement)) return "";
  const variable = node.dataset.variable;
  if (variable) return `{{${variable}}}`;
  if (node.tagName === "BR") return "\n";
  return Array.from(node.childNodes).map(serializeTokenNode).join("");
}

function insertVariableToken(editor: HTMLDivElement, variable: string) {
  const token = createTokenElement(variable);
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || !selectionInside(editor, selection)) {
    editor.appendChild(token);
    placeCaretAfter(token);
    return;
  }
  const range = selection.getRangeAt(0);
  range.deleteContents();
  range.insertNode(token);
  placeCaretAfter(token);
}

function insertPlainTextIntoEditor(text: string) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return;
  const range = selection.getRangeAt(0);
  const fragment = document.createDocumentFragment();
  appendTextNodes(fragment, text);
  const lastNode = fragment.lastChild;
  range.deleteContents();
  range.insertNode(fragment);
  if (lastNode) placeCaretAfter(lastNode);
}

function selectionInside(editor: HTMLDivElement, selection: Selection) {
  const node = selection.anchorNode;
  return Boolean(node && editor.contains(node));
}

function placeCaretAfter(node: Node) {
  const range = document.createRange();
  range.setStartAfter(node);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function chipForVariable(variable: string): CSSProperties {
  const theme = tokenThemeForVariable(variable);
  return { ...chip, background: theme.background, color: theme.color };
}

function tokenThemeForVariable(variable: string) {
  if (variable.startsWith("current")) return { background: "rgba(79, 111, 143, .13)", color: "#3f5f7a" };
  if (variable.startsWith("previous")) return { background: "rgba(111, 127, 90, .14)", color: "#596947" };
  if (variable.includes("Name")) return { background: "rgba(91, 103, 120, .12)", color: "var(--asc-text)" };
  return { background: "var(--asc-bg-subtle)", color: "var(--asc-text-subtle)" };
}

const primaryButton: CSSProperties = { height: 36, border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-primary)", color: "#fff", padding: "0 12px", fontWeight: 950 };
const ghostButton: CSSProperties = { height: 34, border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", color: "var(--asc-text)", padding: "0 12px", fontWeight: 950 };
const modalBackdrop: CSSProperties = { position: "fixed", inset: 0, zIndex: 120, background: "rgba(15,23,42,.46)", display: "grid", placeItems: "center", padding: 18 };
const modal: CSSProperties = { width: "min(980px, calc(100vw - 36px))", maxHeight: "calc(100vh - 48px)", overflowY: "auto", border: "1px solid transparent", borderRadius: "var(--asc-radius-lg)", background: "var(--asc-surface)", boxShadow: "var(--asc-shadow-modal)", padding: 14, display: "grid", gap: 10 };
const modalHead: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 };
const modalTitle: CSSProperties = { margin: 0, fontSize: 18, fontWeight: 950 };
const formGrid: CSSProperties = { display: "grid", gridTemplateColumns: "1.2fr 1.2fr 150px 150px 80px 80px", gap: 8, alignItems: "start" };
const input: CSSProperties = { width: "100%", height: 36, border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", padding: "0 10px", color: "var(--asc-text)" };
const checkLabel: CSSProperties = { height: 36, display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 900 };
const tokenEditor: CSSProperties = { minHeight: 170, border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", color: "var(--asc-text)", padding: 10, lineHeight: 1.5, whiteSpace: "pre-wrap", wordBreak: "break-word", outline: "none" };
const variableBox: CSSProperties = { display: "grid", gap: 6 };
const chipLine: CSSProperties = { display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center", fontSize: 12 };
const chip: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", padding: "5px 8px", fontSize: 12, fontWeight: 900, color: "var(--asc-text-subtle)", cursor: "pointer", boxShadow: "inset 0 0 0 1px var(--asc-border-subtle)" };
const contextPanel: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", padding: 8 };
const contextSummary: CSSProperties = { cursor: "pointer", fontWeight: 950 };
const contextGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 7, marginTop: 8 };
const field: CSSProperties = { display: "grid", gap: 5, color: "var(--asc-text-subtle)", fontSize: 12, fontWeight: 900 };
const previewBox: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-lg)", background: "var(--asc-bg-subtle)", padding: 10, display: "grid", gap: 4 };
const warningText: CSSProperties = { color: "var(--asc-warning-text)", fontWeight: 900 };
const modalActions: CSSProperties = { display: "flex", justifyContent: "flex-end", gap: 8 };
