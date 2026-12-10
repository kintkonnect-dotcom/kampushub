"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { onboardingSchema } from "@/lib/validations/schemas";

export async function completeOnboardingAction(formData: {
  fullName: string;
  phone: string;
  bio: string;
  universityId: string;
  department: string;
  faculty: string;
  courseProgramme: string;
  studyLevel: string;
  roles: string[];
  institutionalEmail: string;
  idNumber: string;
  requestVerification: boolean;
}) {
  const ctx = await requireAuth({ allowUnboarded: true });
  if (!ctx.profileEducationAvailable) {
    return {
      ok: false,
      error:
        "Academic profile storage is unavailable. Ask an administrator to verify the required Supabase migration and RLS policies.",
    };
  }

  const parsed = onboardingSchema.safeParse(formData);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.errors[0]?.message ?? "Invalid onboarding input.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const data = parsed.data;

  const profileUpdates: Record<string, unknown> = {
    full_name: data.fullName,
    phone: data.phone || null,
    bio: data.bio || null,
    university_id: data.universityId,
    onboarding_completed: true,
  };

  if (data.requestVerification && (data.institutionalEmail || data.idNumber)) {
    profileUpdates.verification_status = "pending";
  }

  const { error: profileError } = await supabase
    .from("profiles")
    .update(profileUpdates)
    .eq("id", ctx.userId);

  if (profileError) {
    console.error("Onboarding profile update failed", { code: profileError.code });
    return { ok: false, error: "We couldn’t save your profile. Please try again." };
  }

  const { error: educationError } = await supabase.from("profile_education").upsert(
    {
      user_id: ctx.userId,
      department: data.department,
      faculty: data.faculty,
      course_programme: data.courseProgramme,
      study_level: data.studyLevel,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  if (educationError) {
    console.error("Onboarding education update failed", { code: educationError.code });
    return { ok: false, error: "We couldn’t save your academic details. Please try again." };
  }

  // Sync non-admin roles cleanly (admin role is never touched by user onboarding)
  const existingNonAdminRoles = ctx.roles.filter((r) => r !== "admin");
  const toRemove = existingNonAdminRoles.filter((r) => !data.roles.includes(r));
  const toAdd = data.roles.filter((r) => !existingNonAdminRoles.includes(r));

  if (toRemove.length > 0) {
    await supabase
      .from("user_roles")
      .delete()
      .eq("user_id", ctx.userId)
      .in("role", toRemove);
  }

  if (toAdd.length > 0) {
    const { error: roleInsertError } = await supabase.from("user_roles").insert(
      toAdd.map((role) => ({
        user_id: ctx.userId,
        role,
      }))
    );
    if (roleInsertError) {
      console.error("Onboarding role update failed", { code: roleInsertError.code });
      return { ok: false, error: "We couldn’t update your account roles. Please try again." };
    }
  }

  if (data.requestVerification && (data.institutionalEmail || data.idNumber)) {
    const { error: verificationError } = await supabase.from("verification_requests").insert({
      user_id: ctx.userId,
      university_id: data.universityId,
      institutional_email: data.institutionalEmail || null,
      id_number: data.idNumber || null,
      role_requested: data.roles.includes("university_staff") ? "university_staff" : "student",
      status: "pending",
    });
    if (verificationError) {
      console.error("Onboarding verification request failed", { code: verificationError.code });
      return { ok: false, error: "We couldn’t submit your verification request. Please try again." };
    }
  }

  await writeAuditLog({
    actorId: ctx.userId,
    action: "user.onboarding_completed",
    entityType: "profile",
    entityId: ctx.userId,
    metadata: {
      university_id: data.universityId,
      roles: data.roles,
      verification_requested: Boolean(data.requestVerification),
      department: data.department,
      faculty: data.faculty,
      course_programme: data.courseProgramme,
      study_level: data.studyLevel,
    },
  });

  revalidatePath("/marketplace");
  revalidatePath("/onboarding");
  return { ok: true };
}
