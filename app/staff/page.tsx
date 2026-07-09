import type { CSSProperties } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { prisma } from "@/lib/prisma";
import { requireUser, roleLabel, canManageStaff } from "@/lib/auth";
import { STAFF_PASSWORD_MIN_LENGTH } from "@/features/users/lib/accountSecurity";
import { createStaff, deleteStaff, resetStaffPassword } from "./actions";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ error?: string; status?: string }> };

export default async function StaffPage({ searchParams }: Props) {
  const user = await requireUser();
  const params = await searchParams;
  const staff = await prisma.user.findMany({
    where: { academyId: user.academyId },
    orderBy: [{ role: "asc" }, { createdAt: "desc" }],
  });
  const manageable = canManageStaff(user.role);
  const canDelete = canManageStaff(user.role);
  const activeAdminCount = staff.filter((member) => member.role === "ADMIN" && member.isActive).length;

  return (
    <main style={page}>
      <section style={container}>
        <PageHeader
          eyebrow="직원/계정"
          title="직원/계정 관리"
          description="관리자가 강사와 조교의 아이디, 비밀번호, 권한을 생성하고 관리합니다."
        />

        {params.error && <Notice tone="danger" title="계정 처리 오류">{staffErrorMessage(params.error)}</Notice>}
        {params.status === "created" && <Notice tone="success" title="계정 추가 완료">직원이 발급받은 아이디와 임시 비밀번호로 로그인할 수 있습니다.</Notice>}
        {params.status === "deleted" && <Notice tone="success" title="계정 삭제 완료">직원 계정이 삭제되었습니다.</Notice>}
        {params.status === "password-reset" && (
          <Notice tone="success" title="임시 비밀번호 적용 완료">
            직원에게 임시 비밀번호를 전달한 뒤, 로그인 후 내 계정에서 새 비밀번호로 변경하도록 안내하세요.
          </Notice>
        )}

        {manageable && (
          <section style={card} className="asc-panel asc-panel--subtle">
            <h2 style={sectionTitle}>계정 추가</h2>
            <form action={createStaff} className="asc-form-grid" style={form}>
              <Input label="이름" name="name" required placeholder="예: 김조교" />
              <Input label="아이디" name="loginId" required placeholder="assistant01" />
              <Input label="임시 비밀번호" name="password" type="password" required minLength={STAFF_PASSWORD_MIN_LENGTH} />
              <Input label="임시 비밀번호 확인" name="confirmPassword" type="password" required minLength={STAFF_PASSWORD_MIN_LENGTH} />
              <Select label="직위" name="role" defaultValue="ASSISTANT">
                <option value="MANAGER">실장</option>
                <option value="TEACHER">강사</option>
                <option value="ASSISTANT">조교</option>
                <option value="ADMIN">관리자</option>
              </Select>
              <div style={addAction} className="asc-form-actions">
                <Button type="submit">추가</Button>
              </div>
            </form>
          </section>
        )}

        <div style={tableWrap} className="asc-panel">
          <table style={table}>
            <thead>
              <tr>
                <th style={th}>이름</th>
                <th style={th}>아이디</th>
                <th style={th}>직위</th>
                <th style={th}>상태</th>
                <th style={th}>생성일</th>
                <th style={th}>관리</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((member) => (
                <tr key={member.id}>
                  <td style={td}><b>{member.name}</b></td>
                  <td style={td}>{member.loginId}</td>
                  <td style={td}><Badge tone="navy">{roleLabel(member.role)}</Badge></td>
                  <td style={td}><Badge tone={member.isActive ? "green" : "gray"}>{member.isActive ? "활성" : "비활성"}</Badge></td>
                  <td style={td}>{new Date(member.createdAt).toLocaleDateString("ko-KR")}</td>
                  <td style={td}>
                    <div className="asc-action-group">
                      {member.role === "ASSISTANT" && member.isActive && (
                        <ButtonLink href={`/work?assistantId=${member.id}`} variant="secondary" size="sm">근무</ButtonLink>
                      )}
                      {manageable && member.id !== user.id && member.isActive && (
                        <details style={resetDetails}>
                          <summary style={resetSummary}>임시 비밀번호</summary>
                          <form action={resetStaffPassword} style={resetForm}>
                            <input type="hidden" name="userId" value={member.id} />
                            <input
                              name="temporaryPassword"
                              type="password"
                              required
                              minLength={STAFF_PASSWORD_MIN_LENGTH}
                              placeholder="임시 비밀번호"
                              aria-label={`${member.name} 임시 비밀번호`}
                              style={compactInput}
                            />
                            <input
                              name="confirmTemporaryPassword"
                              type="password"
                              required
                              minLength={STAFF_PASSWORD_MIN_LENGTH}
                              placeholder="다시 입력"
                              aria-label={`${member.name} 임시 비밀번호 확인`}
                              style={compactInput}
                            />
                            <button style={resetButton}>적용</button>
                          </form>
                        </details>
                      )}
                      {canDelete && member.id !== user.id && !(member.role === "ADMIN" && member.isActive && activeAdminCount <= 1) ? (
                        <form action={deleteStaff}>
                          <input type="hidden" name="userId" value={member.id} />
                          <Button type="submit" variant="danger" size="sm">삭제</Button>
                        </form>
                      ) : <span style={muted}>-</span>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

function staffErrorMessage(error: string) {
  if (error === "permission") return "계정 생성과 권한 변경은 관리자만 할 수 있습니다.";
  if (error === "empty") return "이름, 아이디, 비밀번호를 입력하세요.";
  if (error === "duplicate") return "이미 사용 중인 아이디입니다.";
  if (error === "password-empty") return "임시 비밀번호를 입력하세요.";
  if (error === "password-short") return `임시 비밀번호는 최소 ${STAFF_PASSWORD_MIN_LENGTH}자 이상이어야 합니다.`;
  if (error === "password-mismatch") return "임시 비밀번호와 확인 값이 일치하지 않습니다.";
  if (error === "password-self") return "본인 비밀번호는 내 계정에서 직접 변경하세요.";
  if (error === "self") return "본인 계정은 삭제할 수 없습니다.";
  if (error === "last-admin") return "마지막 활성 관리자 계정은 삭제할 수 없습니다.";
  if (error === "delete-linked") return "담당 학생, 반, 업무, 근무, 메모 등 연결 기록이 있는 계정은 삭제할 수 없습니다. 운영 기록을 보존해야 합니다.";
  if (error === "missing") return "대상 계정을 찾을 수 없습니다.";
  return "권한 또는 입력값을 확인하세요.";
}

const page: CSSProperties = { minHeight: "100vh", padding: 12, background: "var(--asc-bg-subtle)", color: "var(--asc-text)" };
const container: CSSProperties = { display: "grid", gap: 12, width: "100%", maxWidth: "none", margin: 0 };
const card: CSSProperties = { margin: 0, border: "1px solid transparent", boxShadow: "var(--asc-shadow-sm)" };
const sectionTitle: CSSProperties = { margin: "0 0 10px", fontSize: 16, fontWeight: 950 };
const form: CSSProperties = { alignItems: "end" };
const addAction: CSSProperties = { gridColumn: "auto" };
const tableWrap: CSSProperties = { overflow: "auto", padding: 0, border: "1px solid transparent", boxShadow: "var(--asc-shadow-sm)" };
const table: CSSProperties = { width: "100%", borderCollapse: "collapse", minWidth: 760 };
const th: CSSProperties = { textAlign: "left", padding: "9px 12px", borderBottom: "1px solid var(--asc-row-divider)", background: "var(--asc-bg-subtle)", color: "var(--asc-text-subtle)", fontSize: 12, fontWeight: 950, whiteSpace: "nowrap", position: "sticky", top: 0, zIndex: 1 };
const td: CSSProperties = { padding: "9px 12px", borderBottom: "1px solid var(--asc-row-divider)", verticalAlign: "middle", fontSize: 13 };
const muted: CSSProperties = { color: "var(--asc-text-muted)", fontWeight: 700 };
const resetDetails: CSSProperties = { position: "relative" };
const resetSummary: CSSProperties = { listStyle: "none", cursor: "pointer", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", color: "var(--asc-text)", padding: "6px 9px", fontSize: 12, fontWeight: 900, whiteSpace: "nowrap" };
const resetForm: CSSProperties = { width: 230, display: "grid", gap: 6, marginTop: 6, padding: 8, borderRadius: "var(--asc-radius-lg)", background: "var(--asc-surface)", boxShadow: "var(--asc-shadow-sm)" };
const compactInput: CSSProperties = { width: "100%", minHeight: 34, border: "1px solid var(--asc-border)", borderRadius: "var(--asc-radius-md)", background: "var(--asc-bg-subtle)", color: "var(--asc-text)", padding: "0 9px", fontSize: 12, fontWeight: 800 };
const resetButton: CSSProperties = { minHeight: 34, border: "1px solid transparent", borderRadius: "var(--asc-radius-md)", background: "var(--asc-primary)", color: "#fff", padding: "0 10px", fontSize: 12, fontWeight: 950 };
