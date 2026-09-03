import { NextResponse } from "next/server";

import { listMidiContentPacks } from "@/lib/content/midi-packs";

export async function GET() {
  return NextResponse.json({ packs: listMidiContentPacks() });
}
