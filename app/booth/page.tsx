import { notFound } from "next/navigation";
import { boothFlags } from "@/lib/booth/config";
import Kiosk from "./_components/Kiosk";

export const dynamic = "force-dynamic";

export default function BoothPage() {
  if (!boothFlags.enabled()) notFound();
  return <Kiosk />;
}
