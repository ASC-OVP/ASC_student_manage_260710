"use server";

import crypto from "crypto";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import {
  DASHBOARD_PATH,
  appUrl,
  clearSession,
  createAuthToken,
  hashPassword,
  hashToken,
  isTemporaryPasswordHash,
  isValidEmail,
  normalizeEmail,
  setSession,
  verifyPassword,
} from "@/lib/auth";

const PASSWORD_MIN_LENGTH = 8;

type RawDb = Pick<typeof prisma, "$executeRaw" | "$queryRaw">;

type AuthUserRow = {
  id: string;
  academyId: string;
  name: string;
  loginId: string;
  email: string | null;
  emailVerified: Date | string | null;
  passwordHash: string;
  role: string;
  isActive: boolean | number;
};

type SignupVerificationRow = {
  id: string;
  userId: string;
  academyId: string;
  isActive: boolean | number;
  emailVerified: Date | string | null;
  usedAt: Date | string | null;
  expiresAt: Date | string;
};

type PasswordResetRow = {
  id: string;
  userId: string;
  usedAt: Date | string | null;
  expiresAt: Date | string;
};

type AcademyCodeRow = {
  code: string;
};

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function authRedirect(path: string, params?: Record<string, string>): never {
  const searchParams = new URLSearchParams(params);
  redirect(searchParams.size ? `${path}?${searchParams.toString()}` : path);
}

function normalizeAcademyCode(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "");
}

function fallbackAcademyCode(academyName: string, email: string) {
  const seed = normalizeAcademyCode(academyName) || normalizeAcademyCode(email.split("@")[0] ?? "") || "asc";
  return `${seed}-${crypto.randomUUID().slice(0, 6)}`;
}

function nowSql() {
  return new Date().toISOString();
}

function isTruthyDb(value: boolean | number) {
  return value === true || value === 1;
}

function isExpired(value: Date | string) {
  return new Date(value).getTime() < Date.now();
}

export async function loginWithEmailAction(formData: FormData) {
  const identifier = text(formData, "identifier") || text(formData, "email");
  const academyCode = text(formData, "academyCode");
  const password = text(formData, "password");

  if (!identifier) authRedirect("/auth/login", { error: "identifier" });
  if (!password) authRedirect("/auth/login", { error: "empty" });

  const normalizedIdentifier = normalizeEmail(identifier);
  const user = isValidEmail(normalizedIdentifier)
    ? await findUserByEmail(normalizedIdentifier)
    : await findUserByAcademyLoginId(academyCode, identifier);

  if (!user || !isTruthyDb(user.isActive) || !verifyPassword(password, user.passwordHash)) {
    authRedirect("/auth/login", { error: isValidEmail(normalizedIdentifier) || academyCode ? "invalid" : "academy" });
  }

  const passwordChangeRequired = isTemporaryPasswordHash(user.passwordHash);
  await setSession(user.id, { passwordChangeRequired });
  redirect(passwordChangeRequired ? "/account?required=1" : DASHBOARD_PATH);
}

export async function startAdminSignupAction(formData: FormData) {
  const academyName = text(formData, "academyName");
  const requestedAcademyCode = normalizeAcademyCode(text(formData, "academyCode"));
  const email = normalizeEmail(text(formData, "email"));

  if (!academyName || !email) authRedirect("/auth/signup", { error: "empty" });
  if (!isValidEmail(email)) authRedirect("/auth/signup", { error: "email" });

  const existingUser = await findUserByEmail(email);
  if (existingUser) {
    if (isTruthyDb(existingUser.isActive)) authRedirect("/auth/signup", { error: "duplicate-email" });
    await resendIncompleteSignupVerification(existingUser, email);
  }

  const academyCode = requestedAcademyCode || fallbackAcademyCode(academyName, email);
  const existingAcademy = await prisma.academy.findUnique({ where: { code: academyCode }, select: { id: true } });
  if (existingAcademy) authRedirect("/auth/signup", { error: "duplicate-code" });

  const user = await prisma.$transaction(async (tx) => {
    const academyId = crypto.randomUUID();
    const userId = crypto.randomUUID();
    const createdAt = nowSql();

    await tx.$executeRaw`
      INSERT INTO "Academy" ("id", "name", "code", "createdAt", "updatedAt")
      VALUES (${academyId}, ${academyName}, ${academyCode}, ${createdAt}, ${createdAt})
    `;

    await tx.$executeRaw`
      INSERT INTO "User" ("id", "academyId", "name", "loginId", "email", "passwordHash", "role", "isActive", "createdAt", "updatedAt")
      VALUES (${userId}, ${academyId}, ${"관리자"}, ${email}, ${email}, ${hashPassword(createAuthToken())}, ${"ADMIN"}, ${false}, ${createdAt}, ${createdAt})
    `;

    return { id: userId, email, name: "관리자" };
  });

  const verification = await sendVerificationEmail(user.id, user.email, user.name);
  authRedirect("/auth/verify-email", {
    sent: "1",
    email,
    academyCode,
    devVerifyUrl: verification.verifyUrl,
  });
}

export async function completeAdminSignupAction(formData: FormData) {
  const token = text(formData, "token");
  const name = text(formData, "name");
  const loginId = text(formData, "loginId");
  const password = text(formData, "password");
  const confirmPassword = text(formData, "confirmPassword");

  if (!token) authRedirect("/auth/signup", { error: "missing-token" });
  if (!name || !loginId || !password || !confirmPassword) authRedirect("/auth/signup", { token, error: "empty" });
  if (password.length < PASSWORD_MIN_LENGTH) authRedirect("/auth/signup", { token, error: "password" });
  if (password !== confirmPassword) authRedirect("/auth/signup", { token, error: "mismatch" });

  const signup = await getValidSignupVerification(token);
  if (!signup) authRedirect("/auth/signup", { error: "invalid-token" });

  const existingLoginId = await prisma.user.findFirst({
    where: {
      academyId: signup.academyId,
      loginId,
      NOT: { id: signup.userId },
    },
    select: { id: true },
  });
  if (existingLoginId) authRedirect("/auth/signup", { token, error: "duplicate-login" });

  const updatedAt = nowSql();
  await prisma.$transaction([
    prisma.$executeRaw`
      UPDATE "User"
      SET "name" = ${name},
          "loginId" = ${loginId},
          "passwordHash" = ${hashPassword(password)},
          "isActive" = ${true},
          "emailVerified" = COALESCE("emailVerified", ${updatedAt}),
          "updatedAt" = ${updatedAt}
      WHERE "id" = ${signup.userId}
    `,
    prisma.$executeRaw`
      UPDATE "EmailVerificationToken"
      SET "usedAt" = ${updatedAt}
      WHERE "id" = ${signup.id}
    `,
  ]);

  await setSession(signup.userId);
  redirect(DASHBOARD_PATH);
}

export async function signupAction(formData: FormData) {
  const token = text(formData, "token");
  if (token) return completeAdminSignupAction(formData);
  return startAdminSignupAction(formData);
}

export async function requestPasswordResetAction(formData: FormData) {
  const email = normalizeEmail(text(formData, "email"));

  if (isValidEmail(email)) {
    const user = await findUserByEmail(email);
    if (user?.email) {
      const reset = await sendPasswordResetEmail(user.id, user.email, user.name);
      authRedirect("/auth/forgot-password", {
        sent: "1",
        ...(reset.dryRun ? { devResetUrl: reset.resetUrl } : {}),
      });
    }
  }

  authRedirect("/auth/forgot-password", { sent: "1" });
}

export async function resetPasswordAction(formData: FormData) {
  const token = text(formData, "token");
  const password = text(formData, "password");
  const confirmPassword = text(formData, "confirmPassword");

  if (!token) authRedirect("/auth/reset-password", { error: "missing" });
  if (password.length < PASSWORD_MIN_LENGTH) authRedirect("/auth/reset-password", { token, error: "password" });
  if (password !== confirmPassword) authRedirect("/auth/reset-password", { token, error: "mismatch" });

  const resetToken = await findPasswordResetToken(token);
  if (!resetToken || resetToken.usedAt || isExpired(resetToken.expiresAt)) {
    authRedirect("/auth/reset-password", { error: "invalid" });
  }

  const updatedAt = nowSql();
  await prisma.$transaction([
    prisma.$executeRaw`
      UPDATE "User"
      SET "passwordHash" = ${hashPassword(password)}, "updatedAt" = ${updatedAt}
      WHERE "id" = ${resetToken.userId}
    `,
    prisma.$executeRaw`
      UPDATE "PasswordResetToken"
      SET "usedAt" = ${updatedAt}
      WHERE "id" = ${resetToken.id}
    `,
  ]);

  authRedirect("/auth/login", { reset: "1" });
}

export async function verifyEmailAction(token: string) {
  if (!token) return { ok: false, reason: "missing" as const };

  const verification = await findEmailVerification(token);
  if (!verification || verification.usedAt || isExpired(verification.expiresAt)) {
    return { ok: false, reason: "invalid" as const };
  }

  if (!isTruthyDb(verification.isActive)) {
    if (!verification.emailVerified) {
      const updatedAt = nowSql();
      await prisma.$executeRaw`
        UPDATE "User"
        SET "emailVerified" = ${updatedAt}, "updatedAt" = ${updatedAt}
        WHERE "id" = ${verification.userId}
      `;
    }
    return { ok: true, reason: "signup" as const, signupToken: token };
  }

  const updatedAt = nowSql();
  await prisma.$transaction([
    prisma.$executeRaw`
      UPDATE "User"
      SET "emailVerified" = ${updatedAt}, "updatedAt" = ${updatedAt}
      WHERE "id" = ${verification.userId}
    `,
    prisma.$executeRaw`
      UPDATE "EmailVerificationToken"
      SET "usedAt" = ${updatedAt}
      WHERE "id" = ${verification.id}
    `,
  ]);

  return { ok: true, reason: "verified" as const };
}

export async function logoutAction() {
  await clearSession();
  redirect("/");
}

async function resendIncompleteSignupVerification(user: AuthUserRow, requestedEmail: string): Promise<never> {
  const email = user.email ?? requestedEmail;
  const academyCode = await findAcademyCodeById(user.academyId);
  const verification = await sendVerificationEmail(user.id, email, user.name || "관리자");

  authRedirect("/auth/verify-email", {
    sent: "1",
    email,
    academyCode,
    resume: "1",
    devVerifyUrl: verification.verifyUrl,
  });
}

async function findUserByEmail(email: string) {
  const rows = await prisma.$queryRaw<AuthUserRow[]>`
    SELECT "id", "academyId", "name", "loginId", "email", "emailVerified", "passwordHash", "role", "isActive"
    FROM "User"
    WHERE "email" = ${email}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

async function findAcademyCodeById(academyId: string) {
  const rows = await prisma.$queryRaw<AcademyCodeRow[]>`
    SELECT "code"
    FROM "Academy"
    WHERE "id" = ${academyId}
    LIMIT 1
  `;
  return rows[0]?.code ?? "";
}

async function findEmailVerification(token: string) {
  const tokenHash = hashToken(token);
  const rows = await prisma.$queryRaw<SignupVerificationRow[]>`
    SELECT evt."id", evt."userId", evt."usedAt", evt."expiresAt",
           u."academyId", u."isActive", u."emailVerified"
    FROM "EmailVerificationToken" evt
    JOIN "User" u ON u."id" = evt."userId"
    WHERE evt."tokenHash" = ${tokenHash}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

async function getValidSignupVerification(token: string) {
  const signup = await findEmailVerification(token);

  if (!signup || signup.usedAt || isExpired(signup.expiresAt) || isTruthyDb(signup.isActive) || !signup.emailVerified) {
    return null;
  }

  return signup;
}

async function findPasswordResetToken(token: string) {
  const tokenHash = hashToken(token);
  const rows = await prisma.$queryRaw<PasswordResetRow[]>`
    SELECT "id", "userId", "usedAt", "expiresAt"
    FROM "PasswordResetToken"
    WHERE "tokenHash" = ${tokenHash}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

async function findUserByAcademyLoginId(academyCode: string, loginId: string) {
  if (!academyCode) return null;

  const academy = await prisma.academy.findUnique({
    where: { code: normalizeAcademyCode(academyCode) },
    select: { id: true },
  });
  if (!academy) return null;

  return prisma.user.findUnique({
    where: {
      academyId_loginId: {
        academyId: academy.id,
        loginId,
      },
    },
  });
}

async function createPasswordResetToken(db: RawDb, userId: string, tokenHash: string, expiresAt: string) {
  await db.$executeRaw`
    INSERT INTO "PasswordResetToken" ("id", "userId", "tokenHash", "expiresAt", "createdAt")
    VALUES (${crypto.randomUUID()}, ${userId}, ${tokenHash}, ${expiresAt}, ${nowSql()})
  `;
}

async function createEmailVerificationToken(db: RawDb, userId: string, tokenHash: string, expiresAt: string) {
  await db.$executeRaw`
    INSERT INTO "EmailVerificationToken" ("id", "userId", "tokenHash", "expiresAt", "createdAt")
    VALUES (${crypto.randomUUID()}, ${userId}, ${tokenHash}, ${expiresAt}, ${nowSql()})
  `;
}

async function sendPasswordResetEmail(userId: string, email: string, name: string) {
  const token = createAuthToken();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 30).toISOString();
  await createPasswordResetToken(prisma, userId, hashToken(token), expiresAt);

  const resetUrl = appUrl(`/auth/reset-password?token=${encodeURIComponent(token)}`);
  const result = await sendEmail({
    to: email,
    subject: "ASC 비밀번호 재설정",
    text: `${name}님, 아래 링크에서 30분 안에 비밀번호를 재설정하세요.\n\n${resetUrl}`,
    html: `<p>${name}님, 아래 링크에서 30분 안에 비밀번호를 재설정하세요.</p><p><a href="${resetUrl}">비밀번호 재설정</a></p>`,
  });
  return { resetUrl, dryRun: result.dryRun };
}

async function sendVerificationEmail(userId: string, email: string, name: string) {
  const token = createAuthToken();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString();
  await createEmailVerificationToken(prisma, userId, hashToken(token), expiresAt);

  const verifyUrl = appUrl(`/auth/verify-email?token=${encodeURIComponent(token)}`);
  const result = await sendEmail({
    to: email,
    subject: "ASC 관리자 이메일 인증",
    text: `${name}님, 아래 링크에서 이메일 인증을 완료한 뒤 관리자 아이디와 비밀번호를 설정하세요.\n\n${verifyUrl}`,
    html: `<p>${name}님, 아래 링크에서 이메일 인증을 완료한 뒤 관리자 아이디와 비밀번호를 설정하세요.</p><p><a href="${verifyUrl}">이메일 인증하기</a></p>`,
  });
  return { verifyUrl, dryRun: result.dryRun };
}
