"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import {
  createNotification,
  escapeNotificationHtml,
  notifyAdministrators,
} from "@/lib/notifications/service";
import { requireAuth } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { SelfAssignableRole } from "@/lib/types";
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
  roles: SelfAssignableRole[];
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
    return { ok: false, error: "We couldnâ€™t save your academic details. Please try again." };
  }

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      full_name: data.fullName,
      phone: data.phone || null,
      bio: data.bio || null,
      university_id: data.universityId,
      onboarding_completed: true,
    })
    .eq("id", ctx.userId);

  if (profileError) {
    console.error("Onboarding profile update failed", { code: profileError.code });
    return { ok: false, error: "We couldnâ€™t save your profile. Please try again." };
  }

  const existingSelfAssignableRoles = ctx.roles.filter(
    (role): role is "buyer" | "seller" => role === "buyer" || role === "seller"
  );
  const toRemove = existingSelfAssignableRoles.filter((role) => !data.roles.includes(role));
  const toAdd = data.roles.filter((role) => !existingSelfAssignableRoles.includes(role));

  if (toRemove.length > 0) {
    const { error: roleDeleteError } = await supabase
      .from("user_roles")
      .delete()
      .eq("user_id", ctx.userId)
      .in("role", toRemove);
    if (roleDeleteError) {
      console.error("Onboarding role removal failed", { code: roleDeleteError.code });
      return { ok: false, error: "We couldnâ€™t update your account roles. Please try again." };
    }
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
      return { ok: false, error: "We couldnâ€™t update your account roles. Please try again." };
    }
  }

  if (data.requestVerification && (data.institutionalEmail || data.idNumber)) {

    const { data: verificationRequest, error: verificationError } = await supabase
      .from("verification_requests")
      .insert({
        user_id: ctx.userId,
        university_id: data.universityId,
        institutional_email: data.institutionalEmail || null,
        id_number: data.idNumber || null,
        role_requested: "student",
        status: "pending",
      })
      .select("id")
      .single();

    if (verificationError || !verificationRequest) {
      console.error("Onboarding verification request failed", {
        code: verificationError?.code,
      });
      return {
        ok: false,
        error: "We couldn't submit your verification request. Please try again.",
      };
    }
    await Promise.all([
      createNotification({
        userId: ctx.userId,
        type: "verification_submitted",
        title: "Campus verification request submitted",
        body: "We will notify you after an administrator reviews your request.",
        link: "/dashboard/profile",
        eventKey: `verification:${verificationRequest.id}:submitted`,
      }),
      notifyAdministrators({
        type: "verification_pending",
        title: "Campus verification needs review",
        body: `${data.fullName} submitted a campus verification request.`,
        link: "/admin",
        eventKey: `verification:${verificationRequest.id}:pending_review`,
      }),
    ]);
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
  await createNotification({
    userId: ctx.userId,
    type: "welcome",
    title: `Welcome to KAMPUSHUB, ${data.fullName}`,
    body: "Your campus marketplace profile is ready.",
    link: "/marketplace",
    eventKey: `user:${ctx.userId}:onboarding_welcome`,
    email: {
      to: ctx.email,
      subject: "Welcome to KAMPUSHUB",
      html: `<p>Welcome to KAMPUSHUB, ${escapeNotificationHtml(data.fullName)}. Your campus marketplace profile is ready.</p>`,
    },
  });

  revalidatePath("/marketplace");
  revalidatePath("/onboarding");
  return { ok: true };
}
