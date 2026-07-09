"use client";

import type { CSSProperties, MouseEvent, ReactNode } from "react";

type Props = {
  children: ReactNode;
  message: string;
  form?: string;
  name?: string;
  value?: string;
  disabled?: boolean;
  style?: CSSProperties;
};

export default function OmrBulkSubmitButton({ children, message, form, name, value, disabled, style }: Props) {
  function confirmSubmit(event: MouseEvent<HTMLButtonElement>) {
    if (!window.confirm(message)) event.preventDefault();
  }

  return (
    <button type="submit" form={form} name={name} value={value} onClick={confirmSubmit} disabled={disabled} style={style}>
      {children}
    </button>
  );
}
