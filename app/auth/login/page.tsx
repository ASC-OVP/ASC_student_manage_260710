import Link from "next/link";
import { redirect } from "next/navigation";
import { Input, Notice } from "@/components/ui";
import { DASHBOARD_PATH, getCurrentUser } from "@/lib/auth";
import AuthSubmitButton from "@/app/auth/AuthSubmitButton";
import AuthShell, { authForm, authLink, authLinks } from "@/app/auth/AuthShell";
import { loginWithEmailAction } from "@/app/auth/actions";

type Props = { searchParams: Promise<{ error?: string; reset?: string; verified?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const [params, user] = await Promise.all([searchParams, getCurrentUser()]);
  if (user) redirect(DASHBOARD_PATH);

  return (
    <AuthShell
      title="로그인"
      description="관리자 이메일 또는 발급받은 학원 계정으로 운영 보드에 접속합니다."
      footer={
        <div style={authLinks}>
          <Link href="/auth/signup" style={authLink}>관리자 회원가입</Link>
          <Link href="/auth/forgot-password" style={authLink}>비밀번호 찾기</Link>
        </div>
      }
    >
      {params.reset === "1" && <Notice tone="success">비밀번호가 변경되었습니다. 새 비밀번호로 로그인하세요.</Notice>}
      {params.verified === "1" && <Notice tone="success">이메일 인증이 완료되었습니다.</Notice>}
      {params.error === "identifier" && <Notice tone="danger">이메일 또는 아이디를 입력하세요.</Notice>}
      {params.error === "academy" && <Notice tone="danger">아이디로 로그인하려면 학원 코드를 함께 입력하세요.</Notice>}
      {params.error === "empty" && <Notice tone="danger">비밀번호를 입력하세요.</Notice>}
      {params.error === "invalid" && <Notice tone="danger">계정 정보 또는 비밀번호가 올바르지 않습니다.</Notice>}

      <form action={loginWithEmailAction} style={authForm}>
        <Input name="academyCode" label="학원 코드" placeholder="아이디 로그인 시 입력" autoComplete="organization" />
        <Input name="identifier" label="이메일 또는 아이디" placeholder="name@example.com 또는 assistant01" autoComplete="username" required />
        <Input name="password" type="password" label="비밀번호" autoComplete="current-password" required />
        <AuthSubmitButton pendingText="로그인 중">로그인</AuthSubmitButton>
      </form>

      <Link href="/login" style={legacyLink}>기존 학원 코드 로그인 사용</Link>
    </AuthShell>
  );
}

const legacyLink = { ...authLink, display: "inline-flex", justifySelf: "start", fontSize: 13, fontWeight: 850 } as const;
