"use server";

import { canDeactivateAccount, canManageStaff, hashPassword, markTemporaryPasswordHash, requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isPasswordLongEnough, loginIdsEqual, normalizeLoginId } from "@/features/users/lib/accountSecurity";
import { getUserDeletionBlockers } from "@/features/users/lib/userDeletion";
import {
  getStaffPermissionsForAcademy,
  normalizeStaffPermissionSet,
  staffPermissionDefinitions,
  staffPermissionsSettingKey,
} from "@/lib/staffPermissions";
import { Prisma, UserRole } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

const USER_ROLES = Object.values(UserRole) as UserRole[];

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function roleValue(value: string) {
  return USER_ROLES.includes(value as UserRole) ? (value as UserRole) : null;
}

function checked(formData: FormData, key: string) {
  const value = formData.get(key);
  return value === "on" || value === "true" || value === "1";
}

export async function createUserAction(formData: FormData) {
  const user = await requireUser();

  if (!canManageStaff(user.role)) {
    redirect("/users?error=permission");
  }

  const name = text(formData, "name");
  const loginId = normalizeLoginId(text(formData, "loginId"));
  const password = text(formData, "password");
  const confirmPassword = text(formData, "confirmPassword");
  const role = roleValue(text(formData, "role")) ?? UserRole.ASSISTANT;

  if (!name || !loginId || !password) {
    redirect("/users?error=empty");
  }

  if (!isPasswordLongEnough(password)) {
    redirect("/users?error=password-short");
  }

  if (password !== confirmPassword) {
    redirect("/users?error=password-mismatch");
  }

  const existing = (
    await prisma.user.findMany({
      where: { academyId: user.academyId },
      select: { id: true, loginId: true },
    })
  ).find((candidate) => loginIdsEqual(candidate.loginId, loginId));

  if (existing) {
    redirect("/users?error=duplicate");
  }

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
      redirect("/users?error=duplicate");
    }
    throw error;
  }

  revalidatePath("/users");
  revalidatePath("/staff");
  redirect("/users");
}

export async function resetUserPasswordAction(formData: FormData) {
  const user = await requireUser();

  if (!canManageStaff(user.role)) {
    redirect("/users?error=permission");
  }

  const id = text(formData, "userId");
  const temporaryPassword = text(formData, "temporaryPassword");
  const confirmPassword = text(formData, "confirmTemporaryPassword");

  if (!id) {
    redirect("/users?error=missing");
  }

  if (id === user.id) {
    redirect("/users?error=password-self");
  }

  if (!temporaryPassword) {
    redirect("/users?error=password-empty");
  }

  if (!isPasswordLongEnough(temporaryPassword)) {
    redirect("/users?error=password-short");
  }

  if (temporaryPassword !== confirmPassword) {
    redirect("/users?error=password-mismatch");
  }

  const target = await prisma.user.findFirst({
    where: {
      id,
      academyId: user.academyId,
      isActive: true,
    },
    select: { id: true },
  });

  if (!target) {
    redirect("/users?error=missing");
  }

  await prisma.user.update({
    where: { id: target.id },
    data: { passwordHash: markTemporaryPasswordHash(hashPassword(temporaryPassword)) },
  });

  revalidatePath("/users");
  revalidatePath("/staff");
  redirect("/users?status=password-reset");
}

export async function deleteUserAction(formData: FormData) {
  const user = await requireUser();

  if (!canManageStaff(user.role)) {
    redirect("/users?error=permission");
  }

  const id = text(formData, "userId");

  if (!id) {
    redirect("/users?error=missing");
  }

  if (id === user.id) {
    redirect("/users?error=self");
  }

  const target = await prisma.user.findFirst({
    where: {
      id,
      academyId: user.academyId,
    },
    select: {
      id: true,
      role: true,
      isActive: true,
    },
  });

  if (!target) {
    redirect("/users?error=missing");
  }

  if (target.role === UserRole.ADMIN && target.isActive) {
    const activeAdminCount = await prisma.user.count({
      where: {
        academyId: user.academyId,
        role: UserRole.ADMIN,
        isActive: true,
      },
    });

    if (activeAdminCount <= 1) {
      redirect("/users?error=last-admin");
    }
  }

  const blockers = await getUserDeletionBlockers(user.academyId, target.id);
  if (blockers.length > 0) {
    redirect("/users?error=delete-linked");
  }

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

  revalidatePath("/users");
  revalidatePath("/staff");
  redirect("/users?status=deleted");
}

export async function activateUserAction(formData: FormData) {
  const user = await requireUser();

  if (!canDeactivateAccount(user.role)) {
    redirect("/users?error=permission");
  }

  const id = text(formData, "userId");

  if (!id) {
    redirect("/users?error=missing");
  }

  const target = await prisma.user.findFirst({
    where: {
      id,
      academyId: user.academyId,
    },
    select: {
      id: true,
      isActive: true,
    },
  });

  if (!target || target.isActive) {
    redirect("/users?error=missing");
  }

  await prisma.user.update({
    where: { id: target.id },
    data: { isActive: true },
  });

  revalidatePath("/users");
  revalidatePath("/staff");
  redirect("/users");
}

export async function updateUserPermissionsAction(formData: FormData) {
  const user = await requireUser();

  if (!canManageStaff(user.role)) {
    redirect("/users?error=permission");
  }

  const id = text(formData, "userId");
  if (!id) {
    redirect("/users?error=missing");
  }

  const target = await prisma.user.findFirst({
    where: { id, academyId: user.academyId },
    select: { id: true, role: true },
  });

  if (!target || target.role !== UserRole.ASSISTANT) {
    redirect("/users?error=missing");
  }

  const permissions = await getStaffPermissionsForAcademy(user.academyId);
  const nextSet = normalizeStaffPermissionSet(
    Object.fromEntries(staffPermissionDefinitions.map((permission) => [permission.key, checked(formData, permission.key)]))
  );

  if (staffPermissionDefinitions.some((permission) => nextSet[permission.key])) {
    permissions[target.id] = nextSet;
  } else {
    delete permissions[target.id];
  }

  await prisma.academySetting.upsert({
    where: { academyId_key: { academyId: user.academyId, key: staffPermissionsSettingKey } },
    create: {
      academyId: user.academyId,
      key: staffPermissionsSettingKey,
      value: JSON.stringify(permissions),
    },
    update: { value: JSON.stringify(permissions) },
  });

  revalidatePath("/users");
  revalidatePath("/staff");
  revalidatePath("/messages");
  revalidatePath("/omr");
  redirect("/users");
}
