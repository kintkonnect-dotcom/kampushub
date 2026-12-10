import { Navbar } from "@/components/layout/navbar";
import { WalletDashboard } from "@/app/dashboard/wallet/wallet-dashboard";
import { requireAuth } from "@/lib/auth/session";
import { getProfileCompletionStatus } from "@/lib/profile-completion";

export const dynamic = "force-dynamic";

interface WalletPageProps {
  searchParams: Promise<{
    provider?: string;
    reference?: string;
    trxref?: string;
    session_id?: string;
    cancelled?: string;
  }>;
}

export default async function WalletPage({ searchParams }: WalletPageProps) {
  const ctx = await requireAuth();
  const params = await searchParams;
  const isAdmin = ctx.roles.includes("admin");
  const isSeller = ctx.roles.includes("seller");
  const profileComplete =
    isAdmin ||
    (ctx.profileEducationAvailable && getProfileCompletionStatus(ctx.profile).complete);
  const provider =
    params.provider === "paystack" || params.provider === "stripe"
      ? params.provider
      : null;
  const reference =
    provider === "stripe"
      ? params.session_id ?? null
      : provider === "paystack"
        ? params.reference ?? params.trxref ?? null
        : null;

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar
        user={{
          id: ctx.userId,
          fullName: ctx.profile.full_name,
          isAdmin,
        }}
      />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div>
          <p className="text-sm font-medium text-teal-700">Account</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Wallet & earnings</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            Review your ledger activity and request a withdrawal of eligible seller earnings.
            Wallet top-ups cannot currently be used to pay for orders or bookings.
          </p>
        </div>
        <WalletDashboard
          isAdmin={isAdmin}
          isSeller={isSeller}
          profileComplete={profileComplete}
          returnInfo={{
            provider,
            reference,
            cancelled: params.cancelled === "1",
          }}
        />
      </main>
    </div>
  );
}
