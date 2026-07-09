"use server";

import { hashPassword, requireUser, setSession, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isPasswordLongEnough } from "@/features/users/lib/accountSecurity";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

export async function changeOwnPasswordAction(formData: FormData) {
  const user = await requireUser({ allowTemporaryPassword: true });
  const currentPassword = text(formData, "currentPassword");
  const newPassword = text(formData, "newPassword");
  const confirmPassword = text(formData, "confirmPassword");

  if (!currentPassword || !newPassword || !confirmPassword) {
    redirect("/account?error=empty");
  }

  if (!verifyPassword(currentPassword, user.passwordHash)) {
    redirect("/account?error=current");
  }

  if (!isPasswordLongEnough(newPassword)) {
    redirect("/account?error=password-short");
  }

  if (newPassword !== confirmPassword) {
    redirect("/account?error=password-mismatch");
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: hashPassword(newPassword) },
  });

  await setSession(user.id, { passwordChangeRequired: false });
  revalidatePath("/account");
  redirect("/account?status=password-changed");
}
