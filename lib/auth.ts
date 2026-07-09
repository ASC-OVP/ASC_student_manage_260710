import crypto from "crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import type { UserRole } from "@prisma/client";

export const SESSION_COOKIE = "asc_user_id";
export const PASSWORD_CHANGE_REQUIRED_COOKIE = "asc_password_change_required";
export const TEMPORARY_PASSWORD_HASH_PREFIX = "temporary:";
export const DASHBOARD_PATH = "/dashboard";
export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 7,
};
export const PASSWORD_CHANGE_REQUIRED_COOKIE_OPTIONS = SESSION_COOKIE_OPTIONS;

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function createAuthToken() {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function appUrl(path = "/") {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return new URL(path, baseUrl).toString();
}

export function hashPassword(password: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto
    .pbkdf2Sync(password, salt, 100000, 64, "sha512")
    .toString("hex");
  return `${salt}:${hash}`;
}

export function markTemporaryPasswordHash(passwordHash: string) {
  return passwordHash.startsWith(TEMPORARY_PASSWORD_HASH_PREFIX) ? passwordHash : `${TEMPORARY_PASSWORD_HASH_PREFIX}${passwordHash}`;
}

export function isTemporaryPasswordHash(passwordHash: string) {
  return passwordHash.startsWith(TEMPORARY_PASSWORD_HASH_PREFIX);
}

function storedPasswordHash(passwordHash: string) {
  return isTemporaryPasswordHash(passwordHash) ? passwordHash.slice(TEMPORARY_PASSWORD_HASH_PREFIX.length) : passwordHash;
}

export function verifyPassword(password: string, savedHash: string) {
  const [salt, originalHash] = storedPasswordHash(savedHash).split(":");
  if (!salt || !originalHash) return false;
  const hash = crypto
    .pbkdf2Sync(password, salt, 100000, 64, "sha512")
    .toString("hex");
  return hash === originalHash;
}

export async function setSession(userId: string, options?: { passwordChangeRequired?: boolean }) {
  const store = await cookies();
  store.set(SESSION_COOKIE, userId, SESSION_COOKIE_OPTIONS);
  if (options?.passwordChangeRequired === true) {
    store.set(PASSWORD_CHANGE_REQUIRED_COOKIE, "1", PASSWORD_CHANGE_REQUIRED_COOKIE_OPTIONS);
  } else if (options?.passwordChangeRequired === false) {
    store.delete(PASSWORD_CHANGE_REQUIRED_COOKIE);
  }
}

export async function clearSession() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete(PASSWORD_CHANGE_REQUIRED_COOKIE);
}

export async function getCurrentUser() {
  const store = await cookies();
  const userId = store.get(SESSION_COOKIE)?.value;
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { academy: true },
  });

  if (!user || !user.isActive) return null;
  return user;
}

export async function requireUser(options?: { allowTemporaryPassword?: boolean }) {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/login");
  if (!options?.allowTemporaryPassword && isTemporaryPasswordHash(user.passwordHash)) {
    redirect("/account?required=1");
  }
  return user;
}

export async function requireRole(roles: Array<UserRole | string>) {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect("/dashboard");
  return user;
}

export function canManageStaff(role: UserRole | string) {
  return role === "ADMIN";
}

export function canDeactivateAccount(role: UserRole | string) {
  return role === "ADMIN" || role === "TEACHER";
}

export function canCreateTask(role: UserRole | string) {
  return role === "ADMIN" || role === "MANAGER" || role === "TEACHER";
}

export function canManageAnnouncements(role: UserRole | string) {
  return role === "ADMIN" || role === "MANAGER" || role === "TEACHER";
}

export function canEditAll(role: UserRole | string) {
  return role === "ADMIN" || role === "MANAGER";
}

export function roleText(role: UserRole | string) {
  if (role === "ADMIN") return "관리자";
  if (role === "MANAGER") return "실장";
  if (role === "TEACHER") return "강사";
  if (role === "ASSISTANT") return "조교";
  return String(role);
}

export const roleLabel = roleText;
