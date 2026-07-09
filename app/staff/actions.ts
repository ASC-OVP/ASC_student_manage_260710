"use server";

import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/password";
import { markTemporaryPasswordHash, requireRole } from "@/lib/auth";
import { isPasswordLongEnough, loginIdsEqual, normalizeLoginId } from "@/features/users/lib/accountSecurity";
import { getUserDeletionBlockers } from "@/features/users/lib/userDeletion";
import { staffPermissionsSettingKey } from "@/lib/staffPermissions";
import { Prisma, UserRole } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

function text(formData: FormData, key: string) {
  const value = String(formData.get(key) ?? "").trim();
  return value || undefined;
}

function getRole(value: string) {
  return Object.values(UserRole).includes(value as UserRole) ? (value as UserRole) : UserRole.ASSISTANT;
}

export async function createStaff(formData: FormData) {
  const user = await requireRole(["ADMIN"]);
  const name = text(formData, "name");
  const loginId = normalizeLoginId(text(formData, "loginId") ?? "");
  const password = text(formData, "password");
  const confirmPassword = text(formData, "confirmPassword");
  const role = getRole(String(formData.get("role") ?? "ASSISTANT"));

  if (!name || !loginId || !password) redirect("/staff?error=empty");
  if (!isPasswordLongEnough(password)) redirect("/staff?error=password-short");
  if (password !== confirmPassword) redirect("/staff?error=password-mismatch");

  const existing = (
    await prisma.user.findMany({
      where: { academyId: user.academyId },
      select: { id: true, loginId: true },
    })
  ).find((candidate) => loginIdsEqual(candidate.loginId, loginId));
  if (existing) redirect("/staff?error=duplicate");

  try {
    await prisma.user.create({
      data: {
        academyId: user.academyId,
        name,
        loginId,
        passwordHash: markTemporaryPasswordHash(hashPassword(password)),
        role,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      redirect("/staff?error=duplicate");
    }
    throw error;
  }

  revalidatePath("/staff");
  revalidatePath("/users");
  redirect("/staff?status=created");
}

export async function resetStaffPassword(formData: FormData) {
  const user = await requireRole(["ADMIN"]);
  const targetId = text(formData, "userId");
  const temporaryPassword = text(formData, "temporaryPassword");
  const confirmPassword = text(formData, "confirmTemporaryPassword");

  if (!targetId) redirect("/staff?error=missing");
  if (targetId === user.id) redirect("/staff?error=password-self");
  if (!temporaryPassword) redirect("/staff?error=password-empty");
  if (!isPasswordLongEnough(temporaryPassword)) redirect("/staff?error=password-short");
  if (temporaryPassword !== confirmPassword) redirect("/staff?error=password-mismatch");

  const target = await prisma.user.findFirst({
    where: { id: targetId, academyId: user.academyId, isActive: true },
    select: { id: true },
  });
  if (!target) redirect("/staff?error=missing");

  await prisma.user.update({
    where: { id: target.id },
    data: { passwordHash: markTemporaryPasswordHash(hashPassword(temporaryPassword)) },
  });

  revalidatePath("/staff");
  revalidatePath("/users");
  redirect("/staff?status=password-reset");
}

export async function deleteStaff(formData: FormData) {
  const user = await requireRole(["ADMIN"]);

  const targetId = text(formData, "userId");
  if (!targetId) redirect("/staff?error=missing");
  if (targetId === user.id) redirect("/staff?error=self");

  const target = await prisma.user.findFirst({ where: { id: targetId, academyId: user.academyId } });
  if (!target) redirect("/staff?error=missing");

  if (target.role === UserRole.ADMIN && target.isActive) {
    const activeAdminCount = await prisma.user.count({
      where: {
        academyId: user.academyId,
        role: UserRole.ADMIN,
        isActive: true,
      },
    });

    if (activeAdminCount <= 1) redirect("/staff?error=last-admin");
  }

  const blockers = await getUserDeletionBlockers(user.academyId, target.id);
  if (blockers.length > 0) redirect("/staff?error=delete-linked");

  const setting = await prisma.academySetting.findUnique({
    where: { academyId_key: { academyId: user.academyId, key: staffPermissionsSettingKey } },
    select: { value: true },
  });

  await prisma.$transaction(async (tx) => {
    if (setting?.value) {
      try {
        const permissions = JSON.parse(setting.value) as Record<string, unknown>;
        if (Object.hasOwn(permissions, target.id)) {
          delete permissions[target.id];
          await tx.academySetting.update({
            where: { academyId_key: { academyId: user.academyId, key: staffPermissionsSettingKey } },
            data: { value: JSON.stringify(permissions) },
          });
        }
      } catch {
        // Invalid legacy settings should not block deleting an otherwise safe account.
      }
    }

    await tx.user.delete({ where: { id: target.id } });
  });

  revalidatePath("/staff");
  revalidatePath("/users");
  redirect("/staff?status=deleted");
}
