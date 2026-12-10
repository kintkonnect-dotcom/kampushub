import * as React from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Info, Inbox, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function NoticeBanner({
  tone = "info",
  title,
  message,
  actionHref,
  actionLabel,
}: {
  tone?: "info" | "warning" | "success" | "danger";
  title: string;
  message: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  const styles = {
    info: "border-sky-200 bg-sky-50 text-sky-900",
    warning: "border-amber-200 bg-amber-50 text-amber-900",
    success: "border-emerald-200 bg-emerald-50 text-emerald-900",
    danger: "border-red-200 bg-red-50 text-red-900",
  }[tone];

  const Icon =
    tone === "success"
      ? CheckCircle2
      : tone === "danger"
        ? ShieldAlert
        : tone === "warning"
          ? AlertCircle
          : Info;

  return (
    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border p-4 ${styles}`}>
      <div className="flex items-start gap-3">
        <Icon className="h-5 w-5 shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold">{title}</p>
          <p className="text-sm opacity-90">{message}</p>
        </div>
      </div>
      {actionHref && actionLabel && (
        <Link href={actionHref}>
          <Button size="sm" variant="outline" className="bg-white">
            {actionLabel}
          </Button>
        </Link>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionHref,
  actionLabel,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center justify-center py-12 text-center">
        <div className="mb-3 rounded-full bg-slate-100 p-3 text-slate-500">
          <Inbox className="h-6 w-6" />
        </div>
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        <p className="mt-1 max-w-md text-sm text-slate-500">{description}</p>
        {actionHref && actionLabel && (
          <Link href={actionHref} className="mt-4">
            <Button variant="accent">{actionLabel}</Button>
          </Link>
        )}
      </CardContent>
    </Card>
  );
}

export function ErrorState({
  title = "Unable to load data",
  description,
}: {
  title?: string;
  description: string;
}) {
  return (
    <Card className="border-red-200 bg-red-50/40">
      <CardContent className="flex flex-col items-center justify-center py-10 text-center">
        <AlertCircle className="h-7 w-7 text-red-600 mb-2" />
        <h3 className="text-base font-semibold text-red-900">{title}</h3>
        <p className="mt-1 max-w-md text-sm text-red-700">{description}</p>
      </CardContent>
    </Card>
  );
}
