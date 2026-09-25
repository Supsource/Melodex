import { PROJECT_VERSION, type MusicProject } from "../../../src/common/types";

export function pianoNoteProject(): MusicProject {
  const now = new Date().toISOString();
  return {
    version: PROJECT_VERSION,
    id: "proj-one-note",
    name: "One note",
    createdAt: now,
    updatedAt: now,
    bpm: 90,
    key: "C Major",
    timeSignature: "4/4",
    arrangement: [{ id: "sec-1", type: "intro", startBar: 1, length: 2 }],
    tracks: [
      {
        id: "track-piano",
        name: "Piano",
        type: "piano",
        role: "harmony",
        gmProgram: 0,
        color: "#E8D5A3",
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        clips: [
          {
            id: "clip-piano",
            trackId: "track-piano",
            section: "intro",
            startBar: 1,
            lengthBars: 2,
            pattern: "intro",
            notes: [
              {
                id: "n-c4",
                pitch: 60,
                startTick: 0,
                durationTicks: 960,
                velocity: 100,
                channel: 0,
              },
            ],
            updatedAt: now,
          },
        ],
        midiData: {
          clips: [
            {
              id: "clip-piano",
              trackId: "track-piano",
              section: "intro",
              startBar: 1,
              lengthBars: 2,
              pattern: "intro",
              notes: [
                {
                  id: "n-c4",
                  pitch: 60,
                  startTick: 0,
                  durationTicks: 960,
                  velocity: 100,
                  channel: 0,
                },
              ],
              updatedAt: now,
            },
          ],
        },
      },
    ],
    metadata: { playground: true, test: "one-note" },
    durationBars: 2,
  };
}
