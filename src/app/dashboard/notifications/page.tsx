import { requireAuth } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, NoticeBanner } from "@/components/ui/state-blocks";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const ctx = await requireAuth();
  const supabase = await createServerSupabaseClient();
  const { data: notifications, error } = await supabase
    .from("notifications")
    .select("id, type, title, body, is_read, created_at")
    .eq("user_id", ctx.userId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("Dashboard notifications query failed", { code: error.code });
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-teal-700">Updates</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Notifications</h1>
      </header>
      {error ? (
        <NoticeBanner
          tone="danger"
          title="Notifications are temporarily unavailable"
          message="We couldn’t load your notifications. Please try again later."
        />
      ) : notifications?.length ? (
        <div className="space-y-3">
          {notifications.map((notification) => (
            <Card key={notification.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-semibold text-slate-900">{notification.title}</h2>
                    <p className="mt-1 text-sm text-slate-600">{notification.body}</p>
                    <p className="mt-2 text-xs text-slate-500">
                      {new Date(notification.created_at).toLocaleString()} ·{" "}
                      {notification.type.replaceAll("_", " ")}
                    </p>
                  </div>
                  {!notification.is_read && (
                    <span className="shrink-0 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800">
                      Unread
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          title="You’re all caught up"
          description="Account and marketplace updates will appear here."
        />
      )}
    </div>
  );
}
