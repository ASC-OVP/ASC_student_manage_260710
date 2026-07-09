import type { CSSProperties } from "react";
import { Badge, Button, Input, Notice, PageHeader } from "@/components/ui";
import { changeOwnPasswordAction } from "@/app/account/actions";
import { STAFF_PASSWORD_MIN_LENGTH } from "@/features/users/lib/accountSecurity";
import { isTemporaryPasswordHash, requireUser, roleText } from "@/lib/auth";
import { surfaceBorder } from "@/lib/styles";

type Props = {
  searchParams: Promise<{ error?: string; status?: string; required?: string }>;
};

export const dynamic = "force-dynamic";

export default async function AccountPage({ searchParams }: Props) {
  const [user, params] = await Promise.all([requireUser({ allowTemporaryPassword: true }), searchParams]);
  const mustChangePassword = params.required === "1" || isTemporaryPasswordHash(user.passwordHash);

  return (
    <main style={page}>
      <section style={container}>
        <PageHeader
          eyebrow="내 계정"
          title="비밀번호 변경"
          description="임시 비밀번호로 로그인했거나 비밀번호를 바꿔야 할 때 본인 확인 후 직접 변경합니다."
        />

        {params.error && <Notice tone="danger" title="비밀번호 변경 오류">{accountErrorMessage(params.error)}</Notice>}
        {mustChangePassword && params.status !== "password-changed" && (
          <Notice tone="warning" title="비밀번호 변경 필요">
            임시 비밀번호로 로그인했습니다. 계속 사용하기 전에 새 비밀번호로 변경해주세요.
          </Notice>
        )}
        {params.status === "password-changed" && (
          <Notice tone="success" title="비밀번호 변경 완료">
            다음 로그인부터 새 비밀번호를 사용하세요.
          </Notice>
        )}

        <div style={layout}>
          <section style={card}>
            <div style={sectionHead}>
              <h2 style={sectionTitle}>내 로그인 정보</h2>
              <Badge tone={user.isActive ? "green" : "gray"}>{user.isActive ? "활성" : "비활성"}</Badge>
            </div>
            <dl style={infoList}>
              <div style={infoRow}>
                <dt style={infoLabel}>이름</dt>
                <dd style={infoValue}>{user.name}</dd>
              </div>
              <div style={infoRow}>
                <dt style={infoLabel}>아이디</dt>
                <dd style={infoValue}>{user.loginId}</dd>
              </div>
              <div style={infoRow}>
                <dt style={infoLabel}>권한</dt>
                <dd style={infoValue}>{roleText(user.role)}</dd>
              </div>
            </dl>
          </section>

          <section style={card}>
            <div style={sectionHead}>
              <h2 style={sectionTitle}>비밀번호 변경</h2>
            </div>
            <form action={changeOwnPasswordAction} style={form}>
              <Input
                name="currentPassword"
                type="password"
                label="현재 비밀번호"
                autoComplete="current-password"
                required
              />
              <Input
                name="newPassword"
                type="password"
                label="새 비밀번호"
                helperText={`최소 ${STAFF_PASSWORD_MIN_LENGTH}자 이상 입력하세요.`}
                autoComplete="new-password"
                required
                minLength={STAFF_PASSWORD_MIN_LENGTH}
              />
              <Input
                name="confirmPassword"
                type="password"
                label="새 비밀번호 확인"
                autoComplete="new-password"
                required
                minLength={STAFF_PASSWORD_MIN_LENGTH}
              />
              <div className="asc-form-actions">
                <Button type="submit">비밀번호 변경</Button>
              </div>
            </form>
          </section>
        </div>
      </section>
    </main>
  );
}

function accountErrorMessage(error: string) {
  if (error === "empty") return "현재 비밀번호와 새 비밀번호를 모두 입력하세요.";
  if (error === "current") return "현재 비밀번호가 일치하지 않습니다.";
  if (error === "password-short") return `새 비밀번호는 최소 ${STAFF_PASSWORD_MIN_LENGTH}자 이상이어야 합니다.`;
  if (error === "password-mismatch") return "새 비밀번호와 확인 값이 일치하지 않습니다.";
  return "입력값을 확인하세요.";
}

const page: CSSProperties = { minHeight: "100vh", padding: 12, background: "var(--asc-bg-subtle)", color: "var(--asc-text)" };
const container: CSSProperties = { width: "100%", maxWidth: 980, margin: 0, display: "grid", gap: 12 };
const layout: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(260px, 320px) minmax(360px, 1fr)", gap: 10, alignItems: "start" };
const card: CSSProperties = { background: "var(--asc-surface)", border: surfaceBorder, borderRadius: "var(--asc-radius-lg)", padding: 12, boxShadow: "var(--asc-shadow-sm)" };
const sectionHead: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10 };
const sectionTitle: CSSProperties = { margin: 0, fontSize: 16, fontWeight: 950 };
const infoList: CSSProperties = { display: "grid", gap: 0, margin: 0 };
const infoRow: CSSProperties = { display: "grid", gridTemplateColumns: "72px minmax(0, 1fr)", gap: 10, padding: "9px 0", borderTop: "1px solid var(--asc-border-subtle)" };
const infoLabel: CSSProperties = { color: "var(--asc-text-muted)", fontSize: 12, fontWeight: 900 };
const infoValue: CSSProperties = { margin: 0, color: "var(--asc-text)", fontSize: 13, fontWeight: 900 };
const form: CSSProperties = { display: "grid", gap: 10 };
