import { NextResponse } from "next/server";
import { boothFlags, boothPublicConfig } from "@/lib/booth/config";
import { notFound, readKioskId } from "@/lib/booth/server";

export const dynamic = "force-dynamic";

// Public kiosk settings. No secrets, nothing about any guest.
export async function GET() {
  if (!boothFlags.enabled()) return notFound();
  return NextResponse.json({
    config: boothPublicConfig(),
    paired: !!readKioskId(),
    devStore: boothFlags.memoryStore(),
  });
}
