"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { requireAdmin, VIEW_AS_COOKIE } from "@/server/auth/guards";
import { db } from "@/server/db";

/** Admin "View as donor": open the donor side as one active donor sees it, view only. */
export async function viewAsDonorAction(formData: FormData) {
  await requireAdmin();
  const donor = await db.user.findFirst({
    where: { id: String(formData.get("userId") ?? ""), role: "DONOR", status: "ACTIVE" }, select: { id: true },
  });
  if (!donor) redirect("/admin/users");
  (await cookies()).set(VIEW_AS_COOKIE, donor.id, {
    path: "/donor", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60,
  });
  redirect("/donor");
}

export async function exitViewAsAction() {
  await requireAdmin();
  (await cookies()).delete({ name: VIEW_AS_COOKIE, path: "/donor" });
  redirect("/admin/users");
}
