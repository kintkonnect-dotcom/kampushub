import { redirect } from "next/navigation";

export default function LegacyListingPage() {
  redirect("/dashboard/listings");
}
