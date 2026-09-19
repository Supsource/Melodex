import { PROJECT_VERSION, type MusicProject } from "../../../src/common/types";

export function emptyPlaygroundProject(): MusicProject {
  const now = new Date().toISOString();
  return {
    version: PROJECT_VERSION,
    id: crypto.randomUUID(),
    name: "Playground",
    createdAt: now,
    updatedAt: now,
    bpm: 90,
    key: "A Minor",
    timeSignature: "4/4",
    arrangement: [],
    tracks: [],
    metadata: {
      playground: true,
    },
  };
}
