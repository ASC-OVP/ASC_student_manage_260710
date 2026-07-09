import Link from "next/link";
import { Input, Notice } from "@/components/ui";
import AuthSubmitButton from "@/app/auth/AuthSubmitButton";
import AuthShell, { authForm, authLink, authLinks } from "@/app/auth/AuthShell";
import { resetPasswordAction } from "@/app/auth/actions";

type Props = { searchParams: Promise<{ token?: string; error?: string }> };

export default async function ResetPasswordPage({ searchParams }: Props) {
  const params = await searchParams;
  const hasToken = Boolean(params.token);

  return (
    <AuthShell
      title="비밀번호 재설정"
      description="새 비밀번호를 입력하세요. 재설정 링크는 한 번만 사용할 수 있습니다."
      footer={
        <div style={authLinks}>
          <Link href="/auth/login" style={authLink}>로그인</Link>
          <Link href="/auth/forgot-password" style={authLink}>재설정 링크 다시 받기</Link>
        </div>
      }
    >
      {!hasToken && <Notice tone="danger">재설정 토큰이 없습니다. 재설정 링크를 다시 요청하세요.</Notice>}
      {params.error === "password" && <Notice tone="danger">비밀번호는 최소 8자 이상이어야 합니다.</Notice>}
      {params.error === "mismatch" && <Notice tone="danger">비밀번호 확인이 일치하지 않습니다.</Notice>}
      {params.error === "invalid" && <Notice tone="danger">재설정 링크가 만료되었거나 이미 사용되었습니다.</Notice>}

      <form action={resetPasswordAction} style={authForm}>
        <input type="hidden" name="token" value={params.token ?? ""} />
        <Input name="password" type="password" label="새 비밀번호" autoComplete="new-password" required disabled={!hasToken} />
        <Input name="confirmPassword" type="password" label="새 비밀번호 확인" autoComplete="new-password" required disabled={!hasToken} />
        <AuthSubmitButton pendingText="변경 중" disabled={!hasToken}>비밀번호 변경</AuthSubmitButton>
      </form>
    </AuthShell>
  );
}
