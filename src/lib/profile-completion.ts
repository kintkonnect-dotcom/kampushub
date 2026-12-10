import type { Profile } from "@/lib/types";

export function getProfileCompletionStatus(profile: Profile): {
  complete: boolean;
  missing: string[];
} {
  const missing: string[] = [];
  const campus = profile.university;

  if (!profile.onboarding_completed) missing.push("profile onboarding");
  if (!profile.university_id) missing.push("institution");
  if (!campus?.campus_name?.trim() || !campus.city?.trim() || !campus.state?.trim()) {
    missing.push("campus/location");
  }
  if (!profile.education?.department?.trim()) missing.push("department");
  if (!profile.education?.faculty?.trim()) missing.push("faculty");
  if (!profile.education?.course_programme?.trim()) missing.push("course/programme");
  if (!profile.education?.study_level?.trim()) missing.push("study level");

  return { complete: missing.length === 0, missing };
}
