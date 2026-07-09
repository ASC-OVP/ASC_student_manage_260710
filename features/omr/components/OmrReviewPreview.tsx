"use client";

import Image from "next/image";
import { useState } from "react";
import type { CSSProperties } from "react";

const LABEL_NO_PREVIEW = "\uBBF8\uB9AC\uBCF4\uAE30 \uD30C\uC77C\uC774 \uC5C6\uC2B5\uB2C8\uB2E4.";
const LABEL_ZOOM_OUT = "\uCD95\uC18C";
const LABEL_ZOOM_IN = "\uD655\uB300";
const LABEL_OPEN_NEW = "\uC0C8 \uCC3D";
const LABEL_PREVIEW = "\uBBF8\uB9AC\uBCF4\uAE30";
const LABEL_OPEN_PDF = "PDF \uC5F4\uAE30";
const LABEL_OPEN_FILE = "\uD30C\uC77C \uC5F4\uAE30";

type Props = {
  filePath: string | null;
  fileType: string | null;
  fileName: string;
};

export default function OmrReviewPreview({ filePath, fileType, fileName }: Props) {
  const [zoom, setZoom] = useState(1);
  const [imageMetrics, setImageMetrics] = useState<{ src: string; width: number; height: number } | null>(null);

  if (!filePath) {
    return (
      <div style={emptyBox}>
        <b>{fileName}</b>
        <span>{LABEL_NO_PREVIEW}</span>
      </div>
    );
  }

  const isImage = fileType?.startsWith("image/");
  const isPdf = fileType === "application/pdf" || filePath.toLowerCase().endsWith(".pdf");
  const currentImageMetrics = imageMetrics?.src === filePath ? imageMetrics : null;

  return (
    <div style={previewShell}>
      <div style={toolbar}>
        <span style={zoomText}>{Math.round(zoom * 100)}%</span>
        <button type="button" style={toolButton} onClick={() => setZoom((value) => Math.max(0.6, value - 0.2))}>
          {LABEL_ZOOM_OUT}
        </button>
        <button type="button" style={toolButton} onClick={() => setZoom((value) => Math.min(2.4, value + 0.2))}>
          {LABEL_ZOOM_IN}
        </button>
        <a href={filePath} target="_blank" rel="noreferrer" style={openLink}>
          {LABEL_OPEN_NEW}
        </a>
      </div>
      <div style={viewport}>
        {isImage ? (
          <div
            style={{
              ...scaledContent,
              ...imageFrame,
              width: `${zoom * 100}%`,
              aspectRatio: currentImageMetrics ? `${currentImageMetrics.width} / ${currentImageMetrics.height}` : "1 / 1",
            }}
          >
            <Image
              src={filePath}
              alt={`${fileName} ${LABEL_PREVIEW}`}
              fill
              sizes="100vw"
              unoptimized
              style={image}
              onLoad={(event) => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                if (naturalWidth > 0 && naturalHeight > 0) {
                  setImageMetrics({ src: filePath, width: naturalWidth, height: naturalHeight });
                }
              }}
            />
          </div>
        ) : (
          <div style={{ ...scaledContent, width: `${zoom * 100}%`, height: isPdf ? `${680 * zoom}px` : "auto" }}>
            {isPdf && (
              <object data={filePath} type="application/pdf" style={pdf}>
                <a href={filePath} target="_blank" rel="noreferrer">
                  {LABEL_OPEN_PDF}
                </a>
              </object>
            )}
            {!isImage && !isPdf && (
              <div style={emptyBox}>
                <b>{fileName}</b>
                <a href={filePath} target="_blank" rel="noreferrer" style={openLink}>
                  {LABEL_OPEN_FILE}
                </a>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const previewShell: CSSProperties = { display: "grid", gridTemplateRows: "auto minmax(0, 1fr)", gap: 8, minHeight: 0 };
const toolbar: CSSProperties = { display: "flex", alignItems: "center", gap: 6, justifyContent: "flex-end" };
const zoomText: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 12, fontWeight: 900, marginRight: "auto" };
const toolButton: CSSProperties = { border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", color: "var(--asc-text)", padding: "6px 8px", fontSize: 12, fontWeight: 900, cursor: "pointer" };
const openLink: CSSProperties = { ...toolButton, color: "var(--asc-primary-hover)", textDecoration: "none" };
const viewport: CSSProperties = { height: 620, overflow: "auto", border: "1px solid transparent", borderRadius: "var(--asc-radius-lg)", background: "var(--asc-bg-subtle)", boxShadow: "var(--asc-shadow-sm)" };
const scaledContent: CSSProperties = { margin: "0 auto", transition: "width .12s ease, height .12s ease" };
const imageFrame: CSSProperties = { position: "relative", background: "var(--asc-surface)" };
const image: CSSProperties = { objectFit: "contain", background: "var(--asc-surface)" };
const pdf: CSSProperties = { width: "100%", height: "100%", border: 0, background: "var(--asc-surface)" };
const emptyBox: CSSProperties = { border: "1px dashed var(--asc-border-subtle)", borderRadius: "var(--asc-radius-lg)", padding: 16, textAlign: "center", color: "var(--asc-text-muted)", background: "var(--asc-bg-subtle)", display: "grid", gap: 6 };
