"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  GraduationCap,
  Menu,
  ShoppingBag,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface NavbarProps {
  user: {
    id: string;
    fullName: string;
    isAdmin: boolean;
  } | null;
}

const PUBLIC_LINKS = [
  { href: "/marketplace", label: "Marketplace", icon: ShoppingBag },
  { href: "/#campus-services", label: "Services", icon: Wrench },
  { href: "/#student-accommodation", label: "Accommodation", icon: Building2 },
];

export function Navbar({ user }: NavbarProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0f2942] text-white">
              <GraduationCap className="h-5 w-5 text-teal-300" />
            </div>
            <div>
              <span className="block text-base font-bold tracking-tight text-[#0f2942]">
                KAMPUSHUB
              </span>
              <span className="hidden sm:block text-[10px] font-medium text-slate-500 -mt-1">
                Everything Your Campus Needs
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {PUBLIC_LINKS.map((item) => {
              const active = item.href === "/marketplace" && pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-slate-100 text-[#0f2942]"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  )}
                >
                  <Icon className="h-4 w-4 text-[#0d9488]" />
                  {item.label}
                </Link>
              );
            })}
            {user && (
              <Link
                href="/dashboard/wallet"
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  pathname.startsWith("/dashboard/wallet")
                    ? "bg-slate-100 text-[#0f2942]"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                )}
              >
                <Wallet className="h-4 w-4 text-[#0d9488]" />
                Wallet
              </Link>
            )}
          </nav>
        </div>

        <div className="hidden md:flex items-center gap-2.5">
          {user ? (
              <Link
                href={user.isAdmin ? "/admin" : "/dashboard/profile"}
                className="inline-flex h-9 items-center justify-center rounded-md bg-[#0d9488] px-3 text-sm font-medium text-white transition-colors hover:bg-[#0f766e]"
              >
                {user.isAdmin ? "Admin dashboard" : "My profile"}
              </Link>
          ) : (
            <>
              <Link href="/login" className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                Sign in
              </Link>
              <Link href="/register" className="inline-flex h-9 items-center justify-center rounded-md bg-[#0f2942] px-3 text-sm font-medium text-white hover:bg-[#163a5b]">
                Join Campus
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="md:hidden rounded-lg p-2 text-slate-700 hover:bg-slate-100"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Toggle navigation menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2">
          {PUBLIC_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Icon className="h-4 w-4 text-[#0d9488]" />
                {item.label}
              </Link>
            );
          })}
          {user && (
            <Link
              href="/dashboard/wallet"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Wallet className="h-4 w-4 text-[#0d9488]" />
              Wallet
            </Link>
          )}
          <div className="pt-2 border-t border-slate-200 flex flex-col gap-2">
            {user ? (
              <Link
                href={user.isAdmin ? "/admin" : "/dashboard/profile"}
                onClick={() => setMobileOpen(false)}
                className="flex h-10 w-full items-center justify-center rounded-md bg-[#0d9488] px-4 text-sm font-medium text-white"
              >
                {user.isAdmin ? "Admin dashboard" : `My profile (${user.fullName})`}
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex h-10 w-full items-center justify-center rounded-md border border-slate-200 px-4 text-sm font-medium text-slate-700"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex h-10 w-full items-center justify-center rounded-md bg-[#0f2942] px-4 text-sm font-medium text-white"
                >
                  Create Account
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
