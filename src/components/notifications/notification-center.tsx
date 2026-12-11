"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, CheckCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

interface NotificationCenterProps {
  userId: string;
  fullPage?: boolean;
}

function isNotificationItem(value: unknown): value is NotificationItem {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.type === "string" &&
    typeof item.title === "string" &&
    typeof item.body === "string" &&
    (typeof item.link === "string" || item.link === null) &&
    typeof item.is_read === "boolean" &&
    typeof item.created_at === "string"
  );
}

function getError(value: unknown): string | null {
  if (typeof value !== "object" || value === null || !("error" in value)) return null;
  return typeof value.error === "string" ? value.error : null;
}

function safeNotificationHref(link: string | null): string {
  return link?.startsWith("/") && !link.startsWith("//") && !link.includes("\\")
    ? link
    : "/dashboard/notifications";
}

export function NotificationCenter({
  userId,
  fullPage = false,
}: NotificationCenterProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const [notifications, setNotifications] = React.useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [updating, setUpdating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadNotifications = React.useCallback(async () => {
    try {
      const response = await fetch(
        `/api/notifications?limit=${fullPage ? 50 : 8}`,
        { cache: "no-store" }
      );
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(getError(result) ?? "Could not load notifications.");
        return;
      }
      if (
        typeof result !== "object" ||
        result === null ||
        !("notifications" in result) ||
        !Array.isArray(result.notifications) ||
        !("unreadCount" in result) ||
        typeof result.unreadCount !== "number"
      ) {
        setError("The notification response was invalid.");
        return;
      }
      setNotifications(result.notifications.filter(isNotificationItem));
      setUnreadCount(result.unreadCount);
      setError(null);
    } catch {
      setError("Could not reach notifications. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [fullPage]);

  React.useEffect(() => {
    queueMicrotask(() => {
      void loadNotifications();
    });
    const supabase = createClient();
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        () => {
          void loadNotifications();
        }
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Notification realtime subscription failed", { status });
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadNotifications, userId]);

  async function markAsRead(notificationId?: string) {
    setUpdating(true);
    setError(null);
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          notificationId ? { notificationId } : { markAll: true }
        ),
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(getError(result) ?? "Could not update notification status.");
        return false;
      }
      if (notificationId) {
        setNotifications((items) =>
          items.map((item) =>
            item.id === notificationId ? { ...item, is_read: true } : item
          )
        );
        setUnreadCount((count) => Math.max(0, count - 1));
      } else {
        setNotifications((items) => items.map((item) => ({ ...item, is_read: true })));
        setUnreadCount(0);
      }
      return true;
    } catch {
      setError("Could not reach notifications. Please try again.");
      return false;
    } finally {
      setUpdating(false);
    }
  }

  async function openNotification(item: NotificationItem) {
    if (!item.is_read) await markAsRead(item.id);
    setOpen(false);
    router.push(safeNotificationHref(item.link));
  }

  if (fullPage) {
    return (
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-slate-600">
              {unreadCount} unread notification{unreadCount === 1 ? "" : "s"}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={updating || unreadCount === 0}
            onClick={() => void markAsRead()}
          >
            {updating ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />}
            Mark all as read
          </Button>
        </div>
        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        {loading ? (
          <p role="status" className="text-sm text-slate-600">Loading notifications…</p>
        ) : notifications.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <Bell className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 font-medium text-slate-800">You’re all caught up</p>
            <p className="mt-1 text-sm text-slate-500">New account and marketplace updates will appear here.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {notifications.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => void openNotification(item)}
                  className={cn(
                    "w-full rounded-xl border p-4 text-left transition-colors hover:border-teal-300 hover:bg-teal-50/40",
                    item.is_read ? "border-slate-200 bg-white" : "border-teal-200 bg-teal-50/50"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-semibold text-slate-900">{item.title}</span>
                    {!item.is_read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-teal-600" />}
                  </div>
                  <p className="mt-1 text-sm text-slate-700">{item.body}</p>
                  <time className="mt-2 block text-xs text-slate-500" dateTime={item.created_at}>
                    {new Date(item.created_at).toLocaleString()}
                  </time>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  return (
    <div className="relative">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} unread`
            : "Notifications"
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative"
        onClick={() => setOpen((value) => !value)}
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-red-600 px-1 text-[10px] font-bold leading-4 text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </Button>
      {open && (
        <div
          role="dialog"
          aria-label="Recent notifications"
          className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <p className="font-semibold text-slate-900">Notifications</p>
              <p className="text-xs text-slate-500">{unreadCount} unread</p>
            </div>
            <button
              type="button"
              disabled={updating || unreadCount === 0}
              onClick={() => void markAsRead()}
              className="text-xs font-medium text-teal-700 hover:underline disabled:text-slate-400"
            >
              Mark all read
            </button>
          </div>
          {error && <p role="alert" className="px-4 py-2 text-xs text-red-700">{error}</p>}
          <ul className="max-h-96 overflow-y-auto">
            {loading ? (
              <li className="px-4 py-6 text-center text-sm text-slate-500">Loading…</li>
            ) : notifications.length === 0 ? (
              <li className="px-4 py-6 text-center text-sm text-slate-500">No notifications yet.</li>
            ) : (
              notifications.slice(0, 8).map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => void openNotification(item)}
                    className={cn(
                      "w-full border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50",
                      !item.is_read && "bg-teal-50/60"
                    )}
                  >
                    <span className="flex items-start gap-2">
                      {!item.is_read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-teal-600" />}
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-slate-900">{item.title}</span>
                        <span className="mt-0.5 block line-clamp-2 text-xs text-slate-600">{item.body}</span>
                        <time className="mt-1 block text-[11px] text-slate-500" dateTime={item.created_at}>
                          {new Date(item.created_at).toLocaleString()}
                        </time>
                      </span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
          <Link
            href="/dashboard/notifications"
            onClick={() => setOpen(false)}
            aria-current={pathname === "/dashboard/notifications" ? "page" : undefined}
            className="block px-4 py-3 text-center text-sm font-semibold text-teal-700 hover:bg-slate-50"
          >
            View all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
