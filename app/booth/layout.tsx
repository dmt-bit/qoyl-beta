import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Qoyl photo booth",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#0a0a0a",
};

export default function BoothLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-[100dvh] bg-dark text-cream font-sans select-none">{children}</div>;
}
