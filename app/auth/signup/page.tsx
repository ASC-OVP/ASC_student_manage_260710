import Link from "next/link";
import { redirect } from "next/navigation";
import { Input, Notice } from "@/components/ui";
import { DASHBOARD_PATH, getCurrentUser } from "@/lib/auth";
import AuthSubmitButton from "@/app/auth/AuthSubmitButton";
import AuthShell, { authForm, authLink, authLinks } from "@/app/auth/AuthShell";
import { signupAction } from "@/app/auth/actions";

type Props = { searchParams: Promise<{ error?: string; token?: string }> };

export default async function SignupPage({ searchParams }: Props) {
  const [params, user] = await Promise.all([searchParams, getCurrentUser()]);
  if (user) redirect(DASHBOARD_PATH);

  const isSetupStep = Boolean(params.token);

  return (
    <AuthShell
      title={isSetupStep ? "관리자 계정 설정" : "관리자 회원가입"}
      description={
        isSetupStep
          ? "운영 보드에서 사용할 관리자 아이디와 비밀번호를 설정하세요."
          : "관리자 이메일을 등록한 뒤 바로 계정 설정 단계로 이어갈 수 있습니다."
      }
      footer={
        <div style={authLinks}>
          <span>이미 계정이 있나요?</span>
          <Link href="/auth/login" style={authLink}>로그인하기</Link>
        </div>
      }
    >
      {params.error === "empty" && <Notice tone="danger">모든 필수 항목을 입력하세요.</Notice>}
      {params.error === "email" && <Notice tone="danger">올바른 이메일 주소를 입력하세요.</Notice>}
      {params.error === "password" && <Notice tone="danger">비밀번호는 최소 8자 이상이어야 합니다.</Notice>}
      {params.error === "mismatch" && <Notice tone="danger">비밀번호 확인이 일치하지 않습니다.</Notice>}
      {params.error === "duplicate-email" && <Notice tone="danger">이미 가입이 완료된 이메일입니다.</Notice>}
      {params.error === "duplicate-code" && <Notice tone="danger">이미 사용 중인 학원 코드입니다.</Notice>}
      {params.error === "duplicate-login" && <Notice tone="danger">이미 사용 중인 아이디입니다.</Notice>}
      {params.error === "missing-token" && <Notice tone="danger">인증 토큰이 없습니다. 이메일 인증을 다시 진행하세요.</Notice>}
      {params.error === "invalid-token" && <Notice tone="danger">인증 링크가 만료되었거나 이미 사용되었습니다.</Notice>}

      {isSetupStep ? <AdminAccountSetupForm token={params.token ?? ""} /> : <EmailVerificationStartForm />}
    </AuthShell>
  );
}

function EmailVerificationStartForm() {
  return (
    <form action={signupAction} style={authForm}>
      <Input name="academyName" label="학원명" placeholder="예: ASC 대치관" autoComplete="organization" required />
      <Input
        name="academyCode"
        label="학원 코드"
        helperText="조교와 강사가 로그인할 때 쓰는 코드입니다. 비워두면 자동 생성합니다."
        placeholder="asc-daechi"
      />
      <Input name="email" type="email" label="관리자 이메일" placeholder="name@example.com" autoComplete="email" required />
      <AuthSubmitButton pendingText="계정 준비 중">계정 설정으로 계속</AuthSubmitButton>
    </form>
  );
}

function AdminAccountSetupForm({ token }: { token: string }) {
  return (
    <form action={signupAction} style={authForm}>
      <input type="hidden" name="token" value={token} />
      <Input name="name" label="관리자 이름" placeholder="홍길동" autoComplete="name" required />
      <Input
        name="loginId"
        label="관리자 아이디"
        helperText="학원 코드와 함께 로그인할 때 쓰는 아이디입니다."
        placeholder="admin"
        autoComplete="username"
        required
      />
      <Input name="password" type="password" label="비밀번호" helperText="8자 이상 입력하세요." autoComplete="new-password" required />
      <Input name="confirmPassword" type="password" label="비밀번호 확인" autoComplete="new-password" required />
      <AuthSubmitButton pendingText="계정 생성 중">관리자 계정 만들기</AuthSubmitButton>
    </form>
  );
}
