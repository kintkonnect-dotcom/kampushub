import Link from "next/link";
import { OnboardingForm } from "@/app/onboarding/onboarding-form";
import { NoticeBanner } from "@/components/ui/state-blocks";
import { requireAuth } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getProfileCompletionStatus } from "@/lib/profile-completion";
import type { University } from "@/lib/types";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const ctx = await requireAuth({ allowUnboarded: true });
  if (ctx.roles.includes("admin")) {
    redirect("/auth/continue");
  }
  const profileComplete =
    ctx.profileEducationAvailable && getProfileCompletionStatus(ctx.profile).complete;

  const supabase = await createServerSupabaseClient();

  const { data: universities, error: universitiesError } = await supabase
    .from("universities")
    .select("*")
    .order("name", { ascending: true });

  const setupMessage = !ctx.profileEducationAvailable
    ? "Academic profile storage is unavailable. Verify that migration 0007_wallet_withdrawal_profile_completion.sql and its RLS policies are applied to this Supabase project."
    : universitiesError
      ? "Institution data could not be loaded. Verify the Supabase schema and access policies, then try again."
      : !universities?.length
        ? "No institutions are configured yet. Ask an administrator to add an institution and campus."
        : null;

  return (
    <div className="min-h-screen bg-[#f8fafc] py-10 px-4">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <Link href="/marketplace" className="text-sm font-medium text-teal-700 hover:underline">
            Back to marketplace
          </Link>
          <h1 className="text-2xl font-bold text-[#0f2942]">
            {profileComplete
              ? `Your KAMPUSHUB profile, ${ctx.profile.full_name}`
              : `Welcome to KAMPUSHUB, ${ctx.profile.full_name}`}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {profileComplete
              ? "Update your campus details and account roles, including your seller profile."
              : "Configure your campus community and roles to personalize your workspace."}
          </p>
        </div>

        {setupMessage ? (
          <NoticeBanner tone="danger" title="Onboarding is temporarily unavailable" message={setupMessage} />
        ) : (
          <OnboardingForm
            universities={(universities ?? []) as University[]}
            initialFullName={ctx.profile.full_name}
            initialPhone={ctx.profile.phone ?? ""}
            initialBio={ctx.profile.bio ?? ""}
            initialUniversityId={ctx.profile.university_id ?? ""}
            initialDepartment={ctx.profile.education?.department ?? ""}
            initialFaculty={ctx.profile.education?.faculty ?? ""}
            initialCourseProgramme={ctx.profile.education?.course_programme ?? ""}
            initialStudyLevel={ctx.profile.education?.study_level ?? ""}
            initialRoles={ctx.roles}
          />
        )}
      </div>
    </div>
  );
}
