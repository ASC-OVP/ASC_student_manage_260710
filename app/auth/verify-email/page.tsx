import Link from "next/link";
import { ButtonLink, Notice } from "@/components/ui";
import AuthShell, { authLink, authLinks } from "@/app/auth/AuthShell";
import { verifyEmailAction } from "@/app/auth/actions";

type Props = {
  searchParams: Promise<{
    token?: string;
    sent?: string;
    email?: string;
    academyCode?: string;
    devVerifyUrl?: string;
    resume?: string;
  }>;
};

export default async function VerifyEmailPage({ searchParams }: Props) {
  const params = await searchParams;
  const result = params.token ? await verifyEmailAction(params.token) : null;

  return (
    <AuthShell
      title="이메일 확인"
      description="MVP 단계에서는 아래 버튼으로 바로 인증을 완료할 수 있습니다."
      footer={
        <div style={authLinks}>
          <Link href="/auth/login" style={authLink}>로그인하기</Link>
          <Link href="/" style={authLink}>처음으로</Link>
        </div>
      }
    >
      {result?.ok && result.reason === "signup" && (
        <>
          <Notice tone="success" title="인증 완료">
            이제 관리자 아이디와 비밀번호를 만들 수 있습니다.
          </Notice>
          <ButtonLink href={`/auth/signup?token=${encodeURIComponent(result.signupToken)}`} fullWidth>
            아이디와 비밀번호 만들기
          </ButtonLink>
        </>
      )}

      {result?.ok && result.reason === "verified" && (
        <Notice tone="success">이메일 인증이 완료되었습니다. 이제 로그인할 수 있습니다.</Notice>
      )}

      {result && !result.ok && (
        <Notice tone="danger">인증 링크가 만료되었거나 이미 사용되었습니다.</Notice>
      )}

      {params.sent === "1" && (
        <Notice
          tone="success"
          title={params.resume === "1" ? "진행 중인 가입을 이어갑니다" : "계정 설정 준비 완료"}
        >
          {params.email ? `${params.email} 주소로 관리자 가입을 시작했습니다.` : "관리자 가입을 시작했습니다."}
          {params.academyCode ? ` 학원 코드는 ${params.academyCode} 입니다.` : ""}
        </Notice>
      )}

      {params.devVerifyUrl && (
        <Notice tone="info" title="빠른 인증">
          지금은 MVP 단계라 메일 확인 없이 아래 버튼으로 다음 단계로 이동할 수 있습니다.
          <div style={devAction}>
            <ButtonLink href={params.devVerifyUrl} fullWidth>인증하고 계속하기</ButtonLink>
          </div>
        </Notice>
      )}

      {!params.token && params.sent !== "1" && (
        <Notice tone="info">회원가입 화면에서 관리자 이메일을 등록하면 인증 단계가 시작됩니다.</Notice>
      )}
    </AuthShell>
  );
}

const devAction = { marginTop: 10 } as const;
