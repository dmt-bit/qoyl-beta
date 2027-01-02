import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { boothFlags } from "@/lib/booth/config";
import Join from "./Join";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Free photo strip from Qoyl", robots: { index: false, follow: false } };

export default function JoinPage({ params }: { params: { token: string } }) {
  if (!boothFlags.enabled()) notFound();
  return <Join token={params.token} photoToStyleMatch={boothFlags.photoToStyleMatch()} />;
}
