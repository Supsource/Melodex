import { PROJECT_VERSION, type MusicProject } from "../../../src/common/types";

export function minimalMusicProject(overrides: Partial<MusicProject> = {}): MusicProject {
  const now = new Date().toISOString();
  return {
    version: PROJECT_VERSION,
    id: "proj-test",
    name: "Test song",
    createdAt: now,
    updatedAt: now,
    bpm: 85,
    key: "A Minor",
    timeSignature: "4/4",
    arrangement: [{ id: "sec-1", type: "verse", startBar: 1, length: 8 }],
    tracks: [
      {
        id: "track-drums",
        name: "Drums",
        type: "drums",
        role: "drums",
        gmProgram: 0,
        color: "#4FC3F7",
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        clips: [
          {
            id: "clip-1",
            trackId: "track-drums",
            section: "verse",
            startBar: 1,
            lengthBars: 8,
            pattern: "verse",
            notes: [
              {
                id: "n1",
                pitch: 36,
                startTick: 0,
                durationTicks: 240,
                velocity: 90,
                channel: 9,
              },
            ],
            updatedAt: now,
          },
        ],
        midiData: {
          clips: [
            {
              id: "clip-1",
              trackId: "track-drums",
              section: "verse",
              startBar: 1,
              lengthBars: 8,
              pattern: "verse",
              notes: [
                {
                  id: "n1",
                  pitch: 36,
                  startTick: 0,
                  durationTicks: 240,
                  velocity: 90,
                  channel: 9,
                },
              ],
              updatedAt: now,
            },
          ],
        },
      },
    ],
    metadata: { playground: true },
    durationBars: 8,
    ...overrides,
  };
}
