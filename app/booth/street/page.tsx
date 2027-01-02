import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { boothFlags } from "@/lib/booth/config";
import StreetMode from "./StreetMode";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Qoyl street mode", robots: { index: false, follow: false } };

export default function StreetPage() {
  if (!boothFlags.enabled()) notFound();
  return <StreetMode />;
}
