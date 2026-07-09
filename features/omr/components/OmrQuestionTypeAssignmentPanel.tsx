"use client";

import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";
import { saveExamQuestionTypesAction } from "@/features/omr/actions/questionTypeActions";
import type { OmrQuestionTypeOption } from "@/features/omr/components/OmrQuestionTypePicker";

type QuestionRow = {
  no: number;
  answer: string;
  score: number;
  subject: string;
  examTitle: string;
  answerKind: string;
  defaultTypeId: string | null;
  typeLabel: string;
};

type Props = {
  examId: string;
  examTitle: string;
  subject: string;
  questions: QuestionRow[];
  questionTypes: OmrQuestionTypeOption[];
  canManageExam: boolean;
  typeManageHref: string;
  uploadHref: string;
};

const QUESTIONS_PER_PAGE = 10;
const MAX_VISIBLE_PAGE_BUTTONS = 3;

export default function OmrQuestionTypeAssignmentPanel({
  examId,
  examTitle,
  subject,
  questions,
  questionTypes,
  canManageExam,
  typeManageHref,
  uploadHref,
}: Props) {
  const detailTypes = useMemo(() => questionTypes.filter((type) => type.level === 3), [questionTypes]);
  const typeById = useMemo(() => new Map(questionTypes.map((type) => [type.id, type])), [questionTypes]);
  const [activeQuestionNo, setActiveQuestionNo] = useState(questions[0]?.no ?? 1);
  const [questionPage, setQuestionPage] = useState(1);
  const [query, setQuery] = useState("");
  const [collapsedTypeIds, setCollapsedTypeIds] = useState<Set<string>>(() => new Set());
  const [selectedTypeByQuestion, setSelectedTypeByQuestion] = useState<Record<number, string>>(() =>
    Object.fromEntries(questions.map((question) => [question.no, question.defaultTypeId ?? ""]))
  );

  const activeQuestion = questions.find((question) => question.no === activeQuestionNo) ?? questions[0] ?? null;
  const activeTypeId = activeQuestion ? selectedTypeByQuestion[activeQuestion.no] ?? "" : "";
  const activeType = activeTypeId ? typeById.get(activeTypeId) ?? null : null;
  const activePath = activeType ? typePath(activeType, typeById) : [];
  const normalizedQuery = query.trim().toLocaleLowerCase("ko-KR");
  const filteredDetails = normalizedQuery
    ? detailTypes.filter((type) => type.name.toLocaleLowerCase("ko-KR").includes(normalizedQuery) || typePathLabel(type, typeById).toLocaleLowerCase("ko-KR").includes(normalizedQuery))
    : detailTypes;
  const assignedCount = questions.filter((question) => Boolean(selectedTypeByQuestion[question.no])).length;
  const noTypeResult = normalizedQuery.length > 0 && filteredDetails.length === 0;
  const questionPageCount = Math.max(1, Math.ceil(questions.length / QUESTIONS_PER_PAGE));
  const safeQuestionPage = Math.min(questionPage, questionPageCount);
  const questionPageStart = (safeQuestionPage - 1) * QUESTIONS_PER_PAGE;
  const visibleQuestions = questions.slice(questionPageStart, questionPageStart + QUESTIONS_PER_PAGE);
  const questionPageRange =
    questions.length === 0 ? "0 / 0" : `${questionPageStart + 1}-${questionPageStart + visibleQuestions.length} / ${questions.length}`;
  const questionPageWindowStart = Math.min(
    Math.max(safeQuestionPage - MAX_VISIBLE_PAGE_BUTTONS + 1, 1),
    Math.max(questionPageCount - MAX_VISIBLE_PAGE_BUTTONS + 1, 1)
  );
  const questionPageWindowLength = Math.min(MAX_VISIBLE_PAGE_BUTTONS, questionPageCount - questionPageWindowStart + 1);
  const questionPageNumbers = Array.from({ length: questionPageWindowLength }, (_, index) => questionPageWindowStart + index);

  function assignType(typeId: string) {
    if (!activeQuestion || !canManageExam) return;
    setSelectedTypeByQuestion((current) => ({ ...current, [activeQuestion.no]: typeId }));
  }

  function clearActiveType() {
    if (!activeQuestion || !canManageExam) return;
    setSelectedTypeByQuestion((current) => ({ ...current, [activeQuestion.no]: "" }));
  }

  function handleTypeInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const first = filteredDetails[0];
    if (first) assignType(first.id);
  }

  function goToQuestionPage(nextPage: number) {
    const page = Math.min(Math.max(nextPage, 1), questionPageCount);
    setQuestionPage(page);
    const start = (page - 1) * QUESTIONS_PER_PAGE;
    const end = start + QUESTIONS_PER_PAGE;
    const pageQuestions = questions.slice(start, end);
    if (!pageQuestions.some((question) => question.no === activeQuestionNo)) {
      const firstQuestion = pageQuestions[0];
      if (firstQuestion) setActiveQuestionNo(firstQuestion.no);
    }
  }

  function toggleTypeCollapse(typeId: string) {
    setCollapsedTypeIds((current) => {
      const next = new Set(current);
      if (next.has(typeId)) {
        next.delete(typeId);
      } else {
        next.add(typeId);
      }
      return next;
    });
  }

  return (
    <section style={panelShell}>
      <div style={header}>
        <div>
          <h3 style={title}>문제별 유형 설정</h3>
          <p style={muted}>문제의 유형을 분류하고 관리할 수 있습니다.</p>
        </div>
        <span style={countText}>총 {questions.length}문제 · 지정 {assignedCount}문제</span>
      </div>

      <form action={saveExamQuestionTypesAction} style={bodyGrid}>
        <input type="hidden" name="examId" value={examId} />
        {questions.map((question) => (
          <input key={question.no} type="hidden" name={`type-${question.no}`} value={selectedTypeByQuestion[question.no] ?? ""} />
        ))}

        <aside style={questionPane}>
          <div style={paneHeader}>
            <strong>문제 목록</strong>
            <span style={muted}>총 {questions.length}문제</span>
          </div>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleTypeInputKeyDown}
            placeholder="유형명으로 검색"
            style={searchInput}
          />
          <div style={questionList}>
            {visibleQuestions.map((question) => {
              const selected = question.no === activeQuestionNo;
              const typeId = selectedTypeByQuestion[question.no];
              const type = typeId ? typeById.get(typeId) ?? null : null;
              return (
                <button key={question.no} type="button" onClick={() => setActiveQuestionNo(question.no)} style={{ ...questionItem, ...(selected ? questionItemActive : {}) }}>
                  <span style={questionTitle}>{question.no}번 문제</span>
                  <span style={questionMeta}>{type ? typePathLabel(type, typeById) : question.typeLabel || "유형 미지정"}</span>
                </button>
              );
            })}
            {visibleQuestions.length === 0 ? <div style={emptyTree}>문제가 없습니다.</div> : null}
          </div>
          <div style={questionPager}>
            <span style={questionRange}>{questionPageRange}</span>
            {questionPageCount > 1 ? (
              <div style={pagerButtons} aria-label="문제 목록 페이지">
                <button type="button" onClick={() => goToQuestionPage(safeQuestionPage - 1)} style={pagerButton} disabled={safeQuestionPage === 1}>
                  이전
                </button>
                {questionPageNumbers.map((page) => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => goToQuestionPage(page)}
                    style={{ ...pagerButton, ...(page === safeQuestionPage ? pagerButtonActive : {}) }}
                    aria-current={page === safeQuestionPage ? "page" : undefined}
                  >
                    {page}
                  </button>
                ))}
                <button type="button" onClick={() => goToQuestionPage(safeQuestionPage + 1)} style={pagerButton} disabled={safeQuestionPage === questionPageCount}>
                  다음
                </button>
              </div>
            ) : null}
          </div>
        </aside>

        <section style={detailPane}>
          {activeQuestion ? (
            <>
              <section style={infoPanel}>
                <h4 style={sectionTitle}>문제 기본 정보</h4>
                <div style={infoGrid}>
                  <label style={fieldLabel}>문제번호<input value={activeQuestion.no} readOnly style={input} /></label>
                  <label style={fieldLabel}>시험명<input value={examTitle} readOnly style={input} /></label>
                  <label style={fieldLabel}>과목<input value={subject || activeQuestion.subject || "-"} readOnly style={input} /></label>
                  <label style={fieldLabel}>문항 유형<input value={activeQuestion.answerKind} readOnly style={input} /></label>
                  <label style={fieldLabel}>배점<input value={`${activeQuestion.score}점`} readOnly style={input} /></label>
                </div>
              </section>

              <section style={typePanel}>
                <div style={sectionRow}>
                  <div>
                    <h4 style={sectionTitle}>문제 유형 설정</h4>
                    <p style={muted}>유형명을 입력하고 Enter를 누르면 첫 번째 검색 결과가 지정됩니다.</p>
                  </div>
                  <button type="button" onClick={clearActiveType} style={secondaryButton} disabled={!canManageExam || !activeTypeId}>모두 삭제</button>
                </div>

                <label style={fieldLabel}>
                  유형 입력
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={handleTypeInputKeyDown}
                    placeholder="유형명을 입력하세요. 예: 등비수열의 합"
                    style={input}
                    disabled={!canManageExam}
                  />
                </label>
                {noTypeResult ? <p style={notFoundText}>유형이 없습니다</p> : null}

                <div style={chipRow}>
                  {activePath.length > 0 ? (
                    activePath.map((name) => <span key={name} style={chip}>{name}</span>)
                  ) : (
                    <span style={emptyInline}>현재 문제에 지정된 유형이 없습니다.</span>
                  )}
                </div>

                <div style={sectionRow}>
                  <h4 style={sectionTitle}>유형 계층 구조</h4>
                  <Link href={typeManageHref} style={linkButton}>+ 하위 유형 추가</Link>
                </div>
                <div style={treeBox}>
                  {questionTypes.filter((type) => type.level === 1).map((root) => (
                    <TypeTreeNode
                      key={root.id}
                      type={root}
                      types={questionTypes}
                      typeById={typeById}
                      activeTypeId={activeTypeId}
                      collapsedTypeIds={collapsedTypeIds}
                      onToggleCollapse={toggleTypeCollapse}
                      onAssign={assignType}
                      disabled={!canManageExam}
                    />
                  ))}
                  {questionTypes.length === 0 ? <div style={emptyTree}>등록된 유형이 없습니다.</div> : null}
                </div>

                {normalizedQuery ? (
                  <div style={resultList}>
                    {filteredDetails.map((type) => (
                      <button key={type.id} type="button" onClick={() => assignType(type.id)} style={{ ...resultButton, ...(activeTypeId === type.id ? resultButtonActive : {}) }} disabled={!canManageExam}>
                        {typePathLabel(type, typeById)}
                      </button>
                    ))}
                    {noTypeResult ? <div style={emptyTree}>유형이 없습니다</div> : null}
                  </div>
                ) : null}
              </section>
            </>
          ) : (
            <div style={emptyTree}>문제가 없습니다.</div>
          )}

          <div style={footer}>
            <Link href={uploadHref} style={secondaryButton}>취소</Link>
            <button style={primaryButton} disabled={!canManageExam}>저장</button>
          </div>
        </section>
      </form>
    </section>
  );
}

function TypeTreeNode({
  type,
  types,
  typeById,
  activeTypeId,
  collapsedTypeIds,
  onToggleCollapse,
  onAssign,
  disabled,
  depth = 0,
}: {
  type: OmrQuestionTypeOption;
  types: OmrQuestionTypeOption[];
  typeById: Map<string, OmrQuestionTypeOption>;
  activeTypeId: string;
  collapsedTypeIds: Set<string>;
  onToggleCollapse: (typeId: string) => void;
  onAssign: (typeId: string) => void;
  disabled: boolean;
  depth?: number;
}) {
  const children = types.filter((item) => item.parentId === type.id);
  const isDetail = type.level === 3;
  const active = activeTypeId === type.id;
  const canCollapse = !isDetail && children.length > 0;
  const collapsed = collapsedTypeIds.has(type.id);
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          if (isDetail) {
            onAssign(type.id);
          } else if (canCollapse) {
            onToggleCollapse(type.id);
          }
        }}
        style={{
          ...treeRow,
          paddingLeft: 12 + depth * 28,
          cursor: isDetail || canCollapse ? "pointer" : "default",
          ...(active ? treeRowActive : {}),
          ...(isDetail && disabled ? treeRowDisabled : {}),
        }}
        disabled={isDetail && disabled}
        title={isDetail ? typePathLabel(type, typeById) : type.name}
        aria-expanded={canCollapse ? !collapsed : undefined}
      >
        <span style={treeConnector}>{canCollapse ? (collapsed ? "▸" : "▾") : depth > 0 ? "└" : ""}</span>
        <b>{type.name}</b>
        {active ? <span style={currentText}>현재 문제의 세부 유형</span> : null}
      </button>
      {collapsed ? null : children.map((child) => (
        <TypeTreeNode
          key={child.id}
          type={child}
          types={types}
          typeById={typeById}
          activeTypeId={activeTypeId}
          collapsedTypeIds={collapsedTypeIds}
          onToggleCollapse={onToggleCollapse}
          onAssign={onAssign}
          disabled={disabled}
          depth={depth + 1}
        />
      ))}
    </div>
  );
}

function typePath(type: OmrQuestionTypeOption, typeById: Map<string, OmrQuestionTypeOption>) {
  const middle = type.parentId ? typeById.get(type.parentId) ?? null : null;
  const root = middle?.parentId ? typeById.get(middle.parentId) ?? null : null;
  return [root?.name, middle?.name, type.name].filter((name): name is string => Boolean(name));
}

function typePathLabel(type: OmrQuestionTypeOption, typeById: Map<string, OmrQuestionTypeOption>) {
  return typePath(type, typeById).join(" / ");
}

const panelShell: CSSProperties = { display: "grid", gridTemplateRows: "auto minmax(0, 1fr)", minHeight: "min(760px, calc(100vh - 120px))", background: "var(--asc-surface)" };
const header: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 16, alignItems: "end", padding: "18px 22px", borderBottom: "1px solid var(--asc-border-subtle)" };
const title: CSSProperties = { margin: 0, fontSize: 20, fontWeight: 950 };
const muted: CSSProperties = { margin: "4px 0 0", color: "var(--asc-text-muted)", fontSize: 13 };
const countText: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 13, fontWeight: 800 };
const bodyGrid: CSSProperties = { display: "grid", gridTemplateColumns: "330px minmax(0, 1fr)", minHeight: 0 };
const questionPane: CSSProperties = { borderRight: "1px solid var(--asc-border-subtle)", padding: 16, display: "grid", gridTemplateRows: "auto auto auto auto", gap: 10, alignContent: "start", minHeight: 0 };
const paneHeader: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" };
const searchInput: CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid var(--asc-border)", borderRadius: "var(--asc-radius-md)", background: "var(--asc-surface)", color: "var(--asc-text)", padding: "9px 10px", fontSize: 13 };
const questionList: CSSProperties = { display: "grid", alignContent: "start", overflow: "hidden", minHeight: 0, border: "1px solid var(--asc-border-subtle)", borderRadius: "var(--asc-radius-md)" };
const questionItem: CSSProperties = { border: 0, borderBottom: "1px solid var(--asc-border-subtle)", background: "var(--asc-surface)", color: "var(--asc-text)", padding: "12px 14px", textAlign: "left", display: "grid", gap: 4, cursor: "pointer" };
const questionItemActive: CSSProperties = { background: "var(--asc-primary-soft)", boxShadow: "inset 3px 0 0 var(--asc-primary)" };
const questionTitle: CSSProperties = { fontSize: 14, fontWeight: 950 };
const questionMeta: CSSProperties = { fontSize: 12, color: "var(--asc-text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const questionPager: CSSProperties = { display: "grid", justifyItems: "center", gap: 8 };
const questionRange: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 12, fontWeight: 800, textAlign: "center" };
const pagerButtons: CSSProperties = { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 4 };
const pagerButton: CSSProperties = { minWidth: 30, minHeight: 30, borderWidth: 1, borderStyle: "solid", borderColor: "var(--asc-border-subtle)", borderRadius: "var(--asc-radius-sm)", background: "var(--asc-bg-subtle)", color: "var(--asc-text)", padding: "0 8px", fontSize: 12, fontWeight: 900, cursor: "pointer" };
const pagerButtonActive: CSSProperties = { background: "var(--asc-primary)", borderColor: "var(--asc-primary)", color: "#fff" };
const detailPane: CSSProperties = { padding: 16, display: "grid", gridTemplateRows: "auto auto auto", alignContent: "start", gap: 0, minHeight: 0 };
const infoPanel: CSSProperties = { border: "1px solid var(--asc-border-subtle)", borderRadius: "var(--asc-radius-md)", padding: 14 };
const typePanel: CSSProperties = { border: "1px solid var(--asc-border-subtle)", borderRadius: "var(--asc-radius-md)", borderTop: 0, padding: 14, display: "grid", alignContent: "start", gap: 12, minHeight: 0 };
const sectionRow: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" };
const sectionTitle: CSSProperties = { margin: 0, fontSize: 15, fontWeight: 950 };
const infoGrid: CSSProperties = { display: "grid", gridTemplateColumns: "100px minmax(180px, 1fr) 150px 150px 110px", gap: 10, marginTop: 14 };
const fieldLabel: CSSProperties = { display: "grid", gap: 6, color: "var(--asc-text-subtle)", fontSize: 12, fontWeight: 800 };
const input: CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid var(--asc-border)", borderRadius: "var(--asc-radius-md)", background: "var(--asc-surface)", color: "var(--asc-text)", padding: "9px 10px", fontSize: 13, fontWeight: 800 };
const notFoundText: CSSProperties = { margin: "-4px 0 0", color: "var(--asc-danger)", fontSize: 13, fontWeight: 900 };
const chipRow: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8, paddingBottom: 10, borderBottom: "1px solid var(--asc-border-subtle)" };
const chip: CSSProperties = { display: "inline-flex", alignItems: "center", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", color: "var(--asc-text)", padding: "7px 10px", fontSize: 13, fontWeight: 900 };
const emptyInline: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 13 };
const treeBox: CSSProperties = { border: "1px solid var(--asc-border-subtle)", borderRadius: "var(--asc-radius-md)", overflow: "auto", minHeight: 140, maxHeight: 240 };
const treeRow: CSSProperties = { width: "100%", minHeight: 38, border: 0, borderBottom: "1px solid var(--asc-border-subtle)", background: "var(--asc-surface)", color: "var(--asc-text)", display: "flex", alignItems: "center", gap: 10, textAlign: "left", fontSize: 13 };
const treeRowActive: CSSProperties = { background: "var(--asc-primary-soft)" };
const treeRowDisabled: CSSProperties = { color: "var(--asc-text-muted)", cursor: "default" };
const treeConnector: CSSProperties = { width: 14, color: "var(--asc-text-muted)" };
const currentText: CSSProperties = { marginLeft: "auto", color: "var(--asc-primary-hover)", fontSize: 12, fontWeight: 900 };
const emptyTree: CSSProperties = { padding: 14, color: "var(--asc-text-muted)", fontSize: 13 };
const resultList: CSSProperties = { display: "grid", gap: 6, maxHeight: 150, overflow: "auto" };
const resultButton: CSSProperties = { borderWidth: 1, borderStyle: "solid", borderColor: "var(--asc-border-subtle)", borderRadius: "var(--asc-radius-md)", background: "var(--asc-surface)", color: "var(--asc-text)", padding: "9px 10px", textAlign: "left", fontSize: 13, fontWeight: 850, cursor: "pointer" };
const resultButtonActive: CSSProperties = { borderColor: "var(--asc-primary)", background: "var(--asc-primary-soft)", color: "var(--asc-primary-hover)" };
const footer: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12, paddingTop: 16 };
const linkButton: CSSProperties = { border: "1px solid var(--asc-primary)", borderRadius: "var(--asc-radius-md)", background: "var(--asc-surface)", color: "var(--asc-primary-hover)", padding: "8px 10px", textDecoration: "none", fontSize: 13, fontWeight: 900 };
const primaryButton: CSSProperties = { minHeight: 38, display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-primary)", color: "#fff", padding: "0 28px", fontWeight: 950, cursor: "pointer", textDecoration: "none", lineHeight: 1, whiteSpace: "nowrap" };
const secondaryButton: CSSProperties = { minHeight: 38, display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid var(--asc-border)", borderRadius: "var(--asc-radius-md)", background: "var(--asc-surface)", color: "var(--asc-text)", padding: "0 24px", fontWeight: 900, cursor: "pointer", textDecoration: "none", lineHeight: 1, whiteSpace: "nowrap" };
