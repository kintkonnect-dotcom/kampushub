"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { GraduationCap, MessageSquare, ShieldCheck, ShoppingBag } from "lucide-react";

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-teal-50 lg:grid lg:grid-cols-2">
      <aside className="relative hidden min-h-screen overflow-hidden bg-[#0f2942] px-12 py-10 text-white lg:flex lg:flex-col lg:justify-between xl:px-16">
        <div className="absolute -right-28 -top-24 h-96 w-96 rounded-full bg-teal-400/15 blur-3xl" />
        <div className="absolute -bottom-36 -left-24 h-96 w-96 rounded-full bg-sky-400/10 blur-3xl" />
        <Link href="/" className="relative inline-flex w-fit items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10">
            <GraduationCap className="h-6 w-6 text-teal-300" />
          </span>
          <span className="text-lg font-bold tracking-wide">KAMPUSHUB</span>
        </Link>

        <div className="relative max-w-xl">
          <p className="mb-4 inline-flex rounded-full border border-teal-300/30 bg-teal-300/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-teal-200">
            Built for Nigerian campuses
          </p>
          <h1 className="text-4xl font-bold leading-tight tracking-tight xl:text-5xl">
            Everything your campus needs, in one place.
          </h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-slate-300">
            Find trusted essentials, connect with campus service providers, and grow your
            community.
          </p>
          <ul className="mt-8 space-y-4 text-sm text-slate-200">
            <li className="flex items-center gap-3">
              <ShoppingBag className="h-5 w-5 text-teal-300" />
              Shop and sell across your campus
            </li>
            <li className="flex items-center gap-3">
              <MessageSquare className="h-5 w-5 text-teal-300" />
              Connect with people in your community
            </li>
            <li className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-teal-300" />
              Use secure, verified account features
            </li>
          </ul>
        </div>

        <p className="relative text-xs text-slate-400">
          A campus marketplace and community platform.
        </p>
      </aside>

      <section className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-8 lg:px-12">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center justify-between lg:hidden">
            <Link href="/" className="inline-flex items-center gap-2 font-bold text-[#0f2942]">
              <GraduationCap className="h-6 w-6 text-teal-700" />
              KAMPUSHUB
            </Link>
            <Link href="/" className="text-sm font-medium text-slate-600 hover:text-teal-800">
              Home
            </Link>
          </div>
          {children}
          <p className="mt-5 text-center text-xs text-slate-500">
            By continuing, you agree to use KAMPUSHUB responsibly within your campus community.
          </p>
        </div>
      </section>
    </main>
  );
}
