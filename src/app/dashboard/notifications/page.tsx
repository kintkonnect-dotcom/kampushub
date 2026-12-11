import { NotificationCenter } from "@/components/notifications/notification-center";
import { requireAuth } from "@/lib/auth/session";

export default async function NotificationsPage() {
  const ctx = await requireAuth();

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-teal-700">Updates</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Notifications</h1>
      </header>
      <NotificationCenter userId={ctx.userId} fullPage />
    </div>
  );
}
