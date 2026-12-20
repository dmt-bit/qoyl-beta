"use client";

import { usePathname } from "next/navigation";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import FeedbackSurveyTrigger from "@/components/FeedbackSurveyTrigger";
import HomeScreenPrompt from "@/components/HomeScreenPrompt";
import ServiceWorkerRegistrar from "@/components/ServiceWorkerRegistrar";
import { AuthProvider } from "@/lib/auth-context";

// The photo booth kiosk (/booth) runs on a shared device, so it gets none
// of the site chrome: no nav, no sign-in provider (which would restore a
// persisted Supabase session from localStorage), no surveys, no install
// prompt and no site service worker. Everything else is unchanged.
export default function SiteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  if (pathname === "/booth" || pathname.startsWith("/booth/")) return <>{children}</>;
  return (
    <AuthProvider>
      <Nav />
      {children}
      <Footer />
      <FeedbackSurveyTrigger />
      <HomeScreenPrompt />
      <ServiceWorkerRegistrar />
    </AuthProvider>
  );
}
