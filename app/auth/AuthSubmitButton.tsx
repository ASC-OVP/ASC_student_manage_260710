"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui";

export default function AuthSubmitButton({ children, pendingText, disabled }: { children: string; pendingText: string; disabled?: boolean }) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" fullWidth disabled={pending || disabled}>
      {pending ? pendingText : children}
    </Button>
  );
}
