import { NextResponse } from "next/server";

import { getMidiContentPack } from "@/lib/content/midi-packs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ packId: string }> }
) {
  const { packId } = await context.params;
  const pack = getMidiContentPack(packId);
  if (!pack) {
    return NextResponse.json({ error: "Unknown pack" }, { status: 404 });
  }
  return NextResponse.json(pack);
}
