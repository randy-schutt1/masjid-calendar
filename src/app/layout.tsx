import type { Metadata, Viewport } from "next";
import { Amiri, Figtree, Fraunces } from "next/font/google";
import { Suspense } from "react";
import { Toaster } from "@/components/ui/sonner";
import { ListSkeleton } from "@/components/page-header";
import { ViewerGate } from "@/components/viewer-gate";
import { KeepCurrent } from "@/components/keep-current";
import { connection } from "next/server";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { viewerRole } from "@/lib/auth";
import { Tour } from "@/components/tour";
import "./globals.css";

const sans = Figtree({ variable: "--font-sans", subsets: ["latin"] });
const display = Fraunces({ variable: "--font-display", subsets: ["latin"], axes: ["opsz", "SOFT"] });
const amiri = Amiri({ variable: "--font-amiri", subsets: ["arabic"], weight: ["400", "700"] });

const siteName = process.env.NEXT_PUBLIC_SITE_NAME || "Masjid Calendar";

export const metadata: Metadata = {
  title: { default: siteName, template: `%s · ${siteName}` },
  description: "Who is speaking, where, when, and on what — across our masjids — plus upcoming Islamic dates.",
  appleWebApp: { capable: true, title: siteName, statusBarStyle: "default" },
  // Private: keep it out of search engines.
  robots: { index: false, follow: false },
  other: { "app-build": process.env.NEXT_PUBLIC_BUILD ?? "" },
};

export const viewport: Viewport = { themeColor: "#1f5f55", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${amiri.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <SiteHeader />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          <Suspense fallback={<ListSkeleton rows={3} />}>
            <ViewerGate>{children}</ViewerGate>
          </Suspense>
        </main>
        <SiteFooter />
        <Toaster position="top-center" richColors />
        <KeepCurrent />
        <Suspense>
          <Onboarding />
        </Suspense>
      </body>
    </html>
  );
}

/** The first-visit tour, for invited organizers and speakers only. */
async function Onboarding() {
  await connection();
  const role = await viewerRole();
  return role && role !== "leader" ? <Tour role={role} /> : null;
}
