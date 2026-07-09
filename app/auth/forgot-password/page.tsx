import Link from "next/link";
import { ButtonLink, Input, Notice } from "@/components/ui";
import AuthSubmitButton from "@/app/auth/AuthSubmitButton";
import AuthShell, { authForm, authLink, authLinks } from "@/app/auth/AuthShell";
import { requestPasswordResetAction } from "@/app/auth/actions";

type Props = { searchParams: Promise<{ sent?: string; devResetUrl?: string }> };

export default async function ForgotPasswordPage({ searchParams }: Props) {
  const params = await searchParams;

  return (
    <AuthShell
      title="비밀번호 찾기"
      description="등록된 이메일을 입력하면 비밀번호 재설정 링크를 보냅니다."
      footer={
        <div style={authLinks}>
          <Link href="/auth/login" style={authLink}>로그인으로 돌아가기</Link>
          <Link href="/auth/signup" style={authLink}>관리자 회원가입</Link>
        </div>
      }
    >
      {params.sent === "1" && (
        <Notice tone="success">가입된 이메일이라면 재설정 링크를 발송했습니다.</Notice>
      )}

      {params.devResetUrl && (
        <Notice tone="info" title="개발 모드 재설정">
          메일 발송 설정이 없을 때는 아래 버튼으로 재설정 화면을 열 수 있습니다.
          <div style={devAction}>
            <ButtonLink href={params.devResetUrl}>비밀번호 재설정 계속하기</ButtonLink>
          </div>
        </Notice>
      )}

      <Notice tone="info">관리자가 만든 조교 계정은 관리자에게 비밀번호 초기화를 요청하세요.</Notice>

      <form action={requestPasswordResetAction} style={authForm}>
        <Input name="email" type="email" label="이메일" placeholder="name@example.com" autoComplete="email" required />
        <AuthSubmitButton pendingText="발송 중">재설정 링크 보내기</AuthSubmitButton>
      </form>
    </AuthShell>
  );
}

const devAction = { marginTop: 10 } as const;
