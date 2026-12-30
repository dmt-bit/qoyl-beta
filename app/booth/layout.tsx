import type { Metadata, Viewport } from "next";

// The booth screen is for the iPad at the pop-up, not for search engines.
export const metadata: Metadata = {
  title: "Qoyl photobooth",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#ffffff",
};

export default function BoothLayout({ children }: { children: React.ReactNode }) {
  return children;
}
