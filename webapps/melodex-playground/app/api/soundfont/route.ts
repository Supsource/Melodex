import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";

import { NextResponse } from "next/server";

function repoSoundfontPath(): string {
  return path.resolve(process.cwd(), "../../assets/soundfonts/MuseScore_General.sf3");
}

export async function GET() {
  const remote = process.env.NEXT_PUBLIC_SOUNDFONT_URL?.trim();
  if (remote) {
    return NextResponse.redirect(remote, 307);
  }

  const filePath = repoSoundfontPath();
  if (!existsSync(filePath)) {
    return NextResponse.json(
      { error: "SoundFont missing. Set NEXT_PUBLIC_SOUNDFONT_URL or include MuseScore_General.sf3 in the repo." },
      { status: 404 }
    );
  }

  const { size } = statSync(filePath);
  const stream = createReadStream(filePath);
  return new NextResponse(Readable.toWeb(stream) as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(size),
      "Cache-Control": "public, max-age=86400, immutable",
    },
  });
}
