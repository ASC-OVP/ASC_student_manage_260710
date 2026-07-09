"use client";

import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";

type Props = {
  href: string;
  previewHref?: string;
  selected?: boolean;
  children: ReactNode;
};

export default function OmrExamTableRow({ href, previewHref, selected = false, children }: Props) {
  const clickTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
    };
  }, []);

  function handleClick(event: MouseEvent<HTMLTableRowElement>) {
    const target = event.target as HTMLElement | null;
    if (target?.closest("a,button,input,select,textarea,label,form")) return;

    if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
    clickTimerRef.current = Number(window.setTimeout(() => {
      window.location.href = previewHref ?? href;
    }, 220));
  }

  function handleDoubleClick(event: MouseEvent<HTMLTableRowElement>) {
    const target = event.target as HTMLElement | null;
    if (target?.closest("a,button,input,select,textarea,label,form")) return;

    if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
    window.location.href = href;
  }

  return (
    <tr
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      style={{
        background: selected ? "var(--asc-primary-soft)" : undefined,
        cursor: "pointer",
      }}
    >
      {children}
    </tr>
  );
}
