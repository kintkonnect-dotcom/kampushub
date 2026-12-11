"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  CreditCard,
  GraduationCap,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import type { UserRole, VerificationStatus } from "@/lib/types";
import { cn, ROLE_LABELS } from "@/lib/utils";
import { NotificationCenter } from "@/components/notifications/notification-center";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";

interface DashboardShellProps {
  children: React.ReactNode;
  user: {
    id: string;
    fullName: string;
    email: string;
    universityName: string | null;
    verificationStatus: VerificationStatus;
    roles: UserRole[];
  };
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
}

export function DashboardShell({ children, user }: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const [signOutError, setSignOutError] = React.useState<string | null>(null);

  const isAdmin = user.roles.includes("admin");
  const hasAny = (allowed?: UserRole[]) => {
    if (!allowed || allowed.length === 0) return true;
    return isAdmin || user.roles.some((r) => allowed.includes(r));
  };

  const allNavItems: NavItem[] = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/", label: "Home", icon: Home },
    { href: "/marketplace", label: "Browse Marketplace", icon: ShoppingBag },
    { href: "/dashboard/orders", label: "Orders", icon: Package },
    { href: "/dashboard/profile", label: "My Profile", icon: UserRound },
    { href: "/dashboard/settings", label: "Settings", icon: Settings },
    { href: "/dashboard/subscriptions", label: "Subscriptions", icon: CreditCard },
    { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
    {
      href: "/dashboard/listings",
      label: "My Listings",
      icon: Store,
      roles: ["seller"],
    },
    {
      href: "/dashboard/wallet",
      label: "Seller Wallet",
      icon: Wallet,
      roles: ["seller"],
    },
  ];

  const navItems: NavItem[] = allNavItems.filter((item) => hasAny(item.roles));

  const adminItems: NavItem[] = isAdmin
    ? [{ href: "/admin", label: "Admin dashboard", icon: ShieldCheck }]
    : [];

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError(null);
    try {
      const { error } = await createClient().auth.signOut();
      if (error) {
        setSignOutError("Could not sign out. Please try again.");
        return;
      }
      router.replace("/login");
      router.refresh();
    } catch {
      setSignOutError("Could not sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  const renderLinks = (items: NavItem[], onSelect?: () => void) =>
    items.map((item) => {
      const Icon = item.icon;
            const active =
        item.href === "/" ||
        item.href === "/dashboard" ||
        item.href === "/admin"
          ? pathname === item.href
          : pathname.startsWith(item.href);

      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={onSelect}
          className={cn(
            "flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors",
            active
              ? "bg-[#0f2942] text-white"
              : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
          )}
        >
          <span className="flex items-center gap-2.5">
            <Icon className={cn("h-4 w-4", active ? "text-teal-300" : "text-slate-500")} />
            <span>{item.label}</span>
          </span>
        </Link>
      );
    });

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-slate-200 bg-white">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0f2942] text-white">
              <GraduationCap className="h-4 w-4 text-teal-300" />
            </div>
            <span className="text-base font-bold tracking-tight text-[#0f2942]">
              KAMPUSHUB
            </span>
          </Link>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-sm font-semibold text-slate-900 truncate">{user.fullName}</p>
            <p className="text-xs text-slate-500 truncate">
              {user.universityName ?? "Campus not set"}
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {user.verificationStatus === "verified" ? (
                <Badge variant="success">Verified Campus ID</Badge>
              ) : user.verificationStatus === "pending" ? (
                <Badge variant="warning">Verification Pending</Badge>
              ) : (
                <Badge variant="default">Unverified</Badge>
              )}
              {user.roles.slice(0, 2).map((r) => (
                <Badge key={r} variant="teal">
                  {ROLE_LABELS[r]}
                </Badge>
              ))}
            </div>
          </div>

          <nav className="space-y-1">{renderLinks(navItems)}</nav>

          {adminItems.length > 0 && (
            <div className="pt-3 border-t border-slate-200">
              <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Administration
              </p>
              <nav className="space-y-1">{renderLinks(adminItems)}</nav>
            </div>
          )}
        </div>

        <div className="border-t border-slate-200 p-3">
          {signOutError && (
            <p role="alert" className="mb-2 px-2 text-xs text-red-700">
              {signOutError}
            </p>
          )}
          <Button
            variant="ghost"
            className="w-full justify-start text-slate-600"
            onClick={handleSignOut}
            disabled={signingOut}
          >
            <LogOut className="h-4 w-4" />
            {signingOut ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      </aside>

      {/* Mobile Header */}
      <div className="md:hidden sticky top-0 z-40 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4">
        <Link href="/" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0f2942] text-white">
            <GraduationCap className="h-4 w-4 text-teal-300" />
          </div>
          <span className="font-bold text-[#0f2942]">KAMPUSHUB</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="rounded-lg p-2 text-slate-700 hover:bg-slate-100"
          aria-label="Open menu"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 top-14 z-30 overflow-y-auto bg-white p-4 space-y-4">
          <nav className="space-y-1">
            {renderLinks(navItems, () => setMobileMenuOpen(false))}
          </nav>
          {adminItems.length > 0 && (
            <div className="pt-3 border-t border-slate-200">
              <p className="px-3 mb-2 text-xs font-semibold uppercase text-slate-400">
                Administration
              </p>
              <nav className="space-y-1">
                {renderLinks(adminItems, () => setMobileMenuOpen(false))}
              </nav>
            </div>
          )}
          {signOutError && (
            <p role="alert" className="text-center text-xs text-red-700">
              {signOutError}
            </p>
          )}
          <Button
            variant="outline"
            className="w-full"
            onClick={handleSignOut}
            disabled={signingOut}
          >
            <LogOut className="h-4 w-4" />
            {signingOut ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 md:pl-64">
        <div className="flex h-14 items-center justify-end border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <NotificationCenter userId={user.id} />
          <ThemeSwitcher />
        </div>
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </div>
      </main>
    </div>
  );
}
