"use client";

import { useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import type { CSSProperties } from "react";
import { formatOmrBytes, OMR_MAX_BATCH_BYTES, OMR_MAX_BATCH_LABEL, OMR_MAX_FILE_BYTES, OMR_MAX_FILE_LABEL } from "@/features/omr/lib/omrUploadLimits";
import { withJosa } from "@/lib/koreanParticles";

type ExamOption = {
  id: string;
  title: string;
};

type Props = {
  exams: ExamOption[];
  selectedExamId?: string;
};

export default function OmrMultiUploadForm({ exams, selectedExamId }: Props) {
  const [files, setFiles] = useState<Array<{ name: string; size: number }>>([]);
  const totalSize = useMemo(() => files.reduce((sum, file) => sum + file.size, 0), [files]);
  const processableSize = useMemo(() => files.filter((file) => file.size <= OMR_MAX_FILE_BYTES).reduce((sum, file) => sum + file.size, 0), [files]);
  const hasOversizedFile = files.some((file) => file.size > OMR_MAX_FILE_BYTES);
  const isBatchTooLarge = processableSize > OMR_MAX_BATCH_BYTES;
  const isUploadBlocked = hasOversizedFile || isBatchTooLarge;

  return (
    <form
      action="/api/omr/uploads"
      method="post"
      encType="multipart/form-data"
      style={stack}
      onSubmit={(event) => {
        if (isUploadBlocked) event.preventDefault();
      }}
    >
      {selectedExamId ? (
        <input type="hidden" name="examId" value={selectedExamId} />
      ) : (
        <select name="examId" defaultValue="" required style={input}>
          <option value="" disabled>
            검사 선택
          </option>
          {exams.map((exam) => (
            <option key={exam.id} value={exam.id}>
              {exam.title}
            </option>
          ))}
        </select>
      )}

      <section style={uploadArea} aria-label="OMR 파일 선택">
        <div style={uploadAreaHeader}>
          <b>업로드 파일</b>
          <span>PDF 또는 이미지</span>
        </div>
        <input
          name="files"
          type="file"
          accept="application/pdf,image/*,.pdf"
          multiple
          required
          style={fileInput}
          onChange={(event) => {
            const selectedFiles = Array.from(event.currentTarget.files ?? []).map((file) => ({ name: file.name, size: file.size }));
            setFiles(selectedFiles);
          }}
        />

        <p style={hintText}>
          파일 1개 최대 {OMR_MAX_FILE_LABEL}, 한 번에 최대 {OMR_MAX_BATCH_LABEL}까지 업로드할 수 있습니다.
        </p>

        {files.length > 0 && (
          <div style={fileList}>
            <div style={fileListHead}>
              <b>{files.length}개 파일</b>
              <span style={isBatchTooLarge ? dangerText : undefined}>{formatOmrBytes(totalSize)}</span>
            </div>
            {files.map((file, index) => (
              <div key={`${file.name}-${index}`} style={fileRow}>
                <span style={fileName}>{file.name}</span>
                <small style={file.size > OMR_MAX_FILE_BYTES ? dangerText : undefined}>{formatOmrBytes(file.size)}</small>
              </div>
            ))}
            {hasOversizedFile && <p style={dangerText}>{withJosa(OMR_MAX_FILE_LABEL, "을/를")} 넘는 파일을 제거해야 업로드할 수 있습니다.</p>}
            {isBatchTooLarge && <p style={dangerText}>선택한 파일 총 용량이 너무 큽니다. 여러 번 나눠서 업로드해주세요.</p>}
          </div>
        )}
      </section>

      <label style={memoField}>
        <span style={fieldLabel}>메모</span>
        <textarea name="memo" placeholder="업로드 메모를 입력하세요." rows={2} style={memoInput} />
      </label>
      <SubmitButton disabled={exams.length === 0 || isUploadBlocked} />
    </form>
  );
}

function SubmitButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={disabled || pending} style={{ ...primaryButton, opacity: disabled || pending ? 0.55 : 1 }}>
      {pending ? "업로드 중..." : "파일 업로드"}
    </button>
  );
}

const stack: CSSProperties = { display: "grid", gap: 10 };
const input: CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid var(--asc-border-subtle)", borderRadius: "var(--asc-radius-md)", background: "var(--asc-surface)", color: "var(--asc-text)", padding: "8px 9px", fontSize: 13, minWidth: 0 };
const primaryButton: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-primary)", color: "#fff", padding: "9px 11px", fontWeight: 900, fontSize: 13, cursor: "pointer" };
const uploadArea: CSSProperties = {
  display: "grid",
  gap: 9,
  border: "1px solid var(--asc-border-subtle)",
  borderRadius: "var(--asc-radius-md)",
  background: "var(--asc-surface)",
  padding: 11,
};
const uploadAreaHeader: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
  color: "var(--asc-text)",
  fontSize: 13,
};
const fileInput: CSSProperties = { ...input, background: "var(--asc-bg-subtle)" };
const memoField: CSSProperties = {
  display: "grid",
  gap: 6,
  border: "1px solid var(--asc-border-subtle)",
  borderRadius: "var(--asc-radius-md)",
  background: "var(--asc-surface)",
  padding: 10,
};
const fieldLabel: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 12, fontWeight: 900 };
const memoInput: CSSProperties = { ...input, minHeight: 58, resize: "vertical", background: "var(--asc-bg-subtle)" };
const fileList: CSSProperties = { display: "grid", gap: 6, border: "1px solid var(--asc-border-subtle)", borderRadius: "var(--asc-radius-md)", padding: 8, background: "var(--asc-bg-subtle)" };
const fileListHead: CSSProperties = { display: "flex", justifyContent: "space-between", color: "var(--asc-text-subtle)", fontSize: 12 };
const fileRow: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(0, 1fr) 72px", gap: 6, alignItems: "center", fontSize: 12 };
const fileName: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--asc-text)", fontWeight: 800 };
const hintText: CSSProperties = { margin: 0, color: "var(--asc-text-muted)", fontSize: 12, lineHeight: 1.45 };
const dangerText: CSSProperties = { margin: 0, color: "var(--asc-danger)", fontSize: 12, fontWeight: 800 };
