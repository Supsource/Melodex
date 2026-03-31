import { TrackType } from '../common/types';

export const sectionArrangement: Record<string, TrackType[]> = {
  intro: [
    "piano",
    "pads"
  ],
  verse: [
    "drums",
    "bass",
    "piano"
  ],
  chorus: [
    "drums",
    "bass",
    "strings",
    "lead",
    "pads"
  ],
  bridge: [
    "ambient",
    "lead"
  ],
  outro: [
    "piano",
    "pads"
  ]
};

export const optionalSectionArrangement: Record<string, TrackType[]> = {
  intro: ["fx", "ambient"],
  verse: ["percussion", "guitar"],
  chorus: ["guitar", "percussion", "fx"],
  bridge: ["piano", "pads"],
  outro: ["strings", "ambient"]
};
