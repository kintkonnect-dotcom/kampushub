import { OnboardingForm } from "@/app/onboarding/onboarding-form";
import { requireAuth } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { University } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const ctx = await requireAuth({ allowUnboarded: true });
  const supabase = await createServerSupabaseClient();

  const { data: universities } = await supabase
    .from("universities")
    .select("*")
    .order("name", { ascending: true });

  return (
    <div className="min-h-screen bg-[#f8fafc] py-10 px-4">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0f2942]">
            Welcome to KAMPUSHUB, {ctx.profile.full_name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure your campus community and roles to personalize your workspace.
          </p>
        </div>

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
      </div>
    </div>
  );
}
