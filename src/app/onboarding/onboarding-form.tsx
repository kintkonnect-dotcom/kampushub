"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, ShieldCheck } from "lucide-react";
import { completeOnboardingAction } from "@/app/onboarding/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import type { SelfAssignableRole, University, UserRole } from "@/lib/types";
import { cn } from "@/lib/utils";

const ROLE_OPTIONS: Array<{
  id: SelfAssignableRole;
  title: string;
  description: string;
}> = [
  {
    id: "buyer",
    title: "Student / Buyer",
    description: "Browse items, negotiate prices, pay in test mode, and verify deliveries with PIN.",
  },
  {
    id: "seller",
    title: "Student / Seller",
    description: "List campus products, negotiate offers, ship orders, and track ledger earnings.",
  },
  {
    id: "service_provider",
    title: "Service Provider",
    description: "Offer skills (design, tutoring, repairs, photography, hair, laundry) and take bookings.",
  },
  {
    id: "accommodation_agent",
    title: "Accommodation Agent",
    description: "Advertise hostels, rooms, and shared apartments and coordinate inspection requests.",
  },
  {
    id: "delivery_partner",
    title: "Delivery Partner",
    description: "Accept open campus delivery jobs and confirm handovers using buyer PINs.",
  },
  {
    id: "university_staff",
    title: "University Staff",
    description: "Browse verified listings, hire campus services, and purchase from student sellers.",
  },
];

export function OnboardingForm({
  universities,
  initialFullName,
  initialPhone,
  initialBio,
  initialUniversityId,
  initialDepartment,
  initialFaculty,
  initialCourseProgramme,
  initialStudyLevel,
  initialRoles,
}: {
  universities: University[];
  initialFullName: string;
  initialPhone: string;
  initialBio: string;
  initialUniversityId: string;
  initialDepartment: string;
  initialFaculty: string;
  initialCourseProgramme: string;
  initialStudyLevel: string;
  initialRoles: UserRole[];
}) {
  const router = useRouter();
  const [fullName, setFullName] = React.useState(initialFullName);
  const [phone, setPhone] = React.useState(initialPhone);
  const [bio, setBio] = React.useState(initialBio);
  const [universityId, setUniversityId] = React.useState(
    initialUniversityId || universities[0]?.id || ""
  );
  const [department, setDepartment] = React.useState(initialDepartment);
  const [faculty, setFaculty] = React.useState(initialFaculty);
  const [courseProgramme, setCourseProgramme] = React.useState(initialCourseProgramme);
  const [studyLevel, setStudyLevel] = React.useState(initialStudyLevel);
  const [selectedRoles, setSelectedRoles] = React.useState<SelfAssignableRole[]>(() => {
    const valid = initialRoles.filter((r): r is SelfAssignableRole => r !== "admin");
    return valid.length > 0 ? valid : ["buyer"];
  });
  const [requestVerification, setRequestVerification] = React.useState(false);
  const [institutionalEmail, setInstitutionalEmail] = React.useState("");
  const [idNumber, setIdNumber] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  function toggleRole(role: SelfAssignableRole) {
    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (selectedRoles.length === 0) {
      setError("Select at least one role to continue.");
      return;
    }

    setSaving(true);
    try {
      const res = await completeOnboardingAction({
        fullName,
        phone,
        bio,
        universityId,
        department,
        faculty,
        courseProgramme,
        studyLevel,
        roles: selectedRoles,
        institutionalEmail,
        idNumber,
        requestVerification,
      });

      if (!res.ok) {
        setError(res.error ?? "Unable to save onboarding details.");
        return;
      }

      router.replace("/auth/continue");
      router.refresh();
    } catch {
      setError("Unable to save onboarding details. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>1. Campus & Profile Details</CardTitle>
          <CardDescription>
            Tell us your name and Nigerian university campus community.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="fullName">Full Name</Label>
            <Input
              id="fullName"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone">Phone Number (optional)</Label>
            <Input
              id="phone"
              placeholder="+234 800 000 0000"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="university">University / Campus</Label>
            <Select
              id="university"
              value={universityId}
              onChange={(e) => setUniversityId(e.target.value)}
              required
            >
              <option value="" disabled>
              Select your institution and campus
              </option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                {u.name} ({u.short_name}) — {u.campus_name}, {u.city}, {u.state}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="faculty">Faculty / School</Label>
            <Input
              id="faculty"
              value={faculty}
              onChange={(e) => setFaculty(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="department">Department</Label>
            <Input
              id="department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="courseProgramme">Course / Programme</Label>
            <Input
              id="courseProgramme"
              value={courseProgramme}
              onChange={(e) => setCourseProgramme(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="studyLevel">Study Level</Label>
            <Input
              id="studyLevel"
              placeholder="e.g., 300 Level, HND II, Diploma, Staff"
              value={studyLevel}
              onChange={(e) => setStudyLevel(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="bio">Short Bio (optional)</Label>
            <Textarea
              id="bio"
              placeholder="e.g., 300L Computer Science student selling study gear and offering web design."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Choose Your Campus Roles</CardTitle>
          <CardDescription>
            You can select multiple roles (for example, both Buyer and Seller). Administrator access cannot be self-assigned.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {ROLE_OPTIONS.map((role) => {
            const active = selectedRoles.includes(role.id);
            return (
              <button
                type="button"
                key={role.id}
                onClick={() => toggleRole(role.id)}
                className={cn(
                  "flex items-start justify-between rounded-xl border p-4 text-left transition-all cursor-pointer",
                  active
                    ? "border-[#0d9488] bg-teal-50/60 ring-1 ring-[#0d9488]"
                    : "border-slate-200 bg-white hover:border-slate-300"
                )}
              >
                <div className="pr-3">
                  <p className="text-sm font-semibold text-slate-900">{role.title}</p>
                  <p className="mt-1 text-xs text-slate-600">{role.description}</p>
                </div>
                <div
                  className={cn(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                    active
                      ? "border-[#0d9488] bg-[#0d9488] text-white"
                      : "border-slate-300 bg-white"
                  )}
                >
                  {active && <Check className="h-3.5 w-3.5" />}
                </div>
              </button>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#0d9488]" />
            3. Optional Campus Verification Request
          </CardTitle>
          <CardDescription>
            Selecting a university does NOT grant a verified badge automatically. Submit your institutional email or campus ID for administrator review.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={requestVerification}
              onChange={(e) => setRequestVerification(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#0d9488]"
            />
            Request campus identity verification review
          </label>

          {requestVerification && (
            <div className="grid gap-4 sm:grid-cols-2 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="institutionalEmail">Institutional Email (e.g., .edu.ng)</Label>
                <Input
                  id="institutionalEmail"
                  type="email"
                  placeholder="student@unilag.edu.ng"
                  value={institutionalEmail}
                  onChange={(e) => setInstitutionalEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="idNumber">Matric / Staff ID Reference</Label>
                <Input
                  id="idNumber"
                  placeholder="e.g., 200405012"
                  value={idNumber}
                  onChange={(e) => setIdNumber(e.target.value)}
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" size="lg" variant="accent" disabled={saving}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Save & Enter KAMPUSHUB
        </Button>
      </div>
    </form>
  );
}
