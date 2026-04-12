export const drumPatterns = {

  kick: [
    [0,2],
    [0,1.75,2.75],
    [0,1.5,3],
    [0,2,3],
    [0,1,2.5],
    [0,1.5,2,3],
    [0,2,2.75],
    [0,1.25,2.75]
  ],

  snare: [
    [1,3],
    [1,2.75,3],
    [1,3.25],
    [1,2.5,3],
    [1,2.75],
    [1,3,3.25]
  ],

  hats: [
    [0,0.5,1,1.5,2,2.5,3,3.5],
    [0,1,2,3],
    [0,0.5,1.5,2,3],
    [0,0.5,1,1.5,2,3],
    [0,0.75,1.5,2.25,3]
  ]

}

// Bollywood/Tabla-specific percussion patterns
// Tabla uses specific bols (syllables): Dha, Tin, Ka, Na, Te, Ra, Ge, etc.
// MIDI pitches for tabla-like sounds (using GM percussion mapping):
// 38 = Acoustic Snare (Dayan/Tabla right head)
// 45 = Electric Snare (Bayan/Tabla left head)
// 42 = Closed Hi-Hat (Tali/hand clap)
// 46 = Open Hi-Hat (Chhoti/ring)
export const tablaPatterns = {
  // Dha pattern (most common tabla stroke): bass + treble together
  dha: [
    [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    [0, 1, 2, 3],
    [0, 0.5, 2, 2.5, 3],
    [0, 1.5, 2, 3.5]
  ],
  // Keherwa pattern: common Bollywood rhythm
  keherwa: [
    [0, 2],
    [0, 1.5, 2.5],
    [0, 2, 3],
    [0, 1, 2, 3]
  ],
  // Rupak pattern: 7-beat pattern
  rupak: [
    [0, 1, 2],
    [0, 0.75, 1.5, 2],
    [0, 1, 2, 2.75],
    [0, 0.5, 1, 2, 2.5]
  ],
  // Dadra pattern: 6-beat pattern
  dadra: [
    [0, 1.5, 2, 3],
    [0, 1, 2.5, 3],
    [0, 1.5, 2.5, 3.5],
    [0, 1, 2, 3.5]
  ],
  // Teental pattern: 16-beat (4 bar) pattern
  teental: [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
    [0, 1, 2.5, 4, 5, 6, 7.5, 8, 9, 10, 11.5, 12, 13, 14, 15, 16],
    [0, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14, 16],
    [0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15, 16]
  ]
}

// Generic world/ethnic percussion patterns
export const worldPercPatterns = {
  // Shaker/rattle patterns
  shaker: [
    [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    [0, 1, 2, 3],
    [0, 0.5, 1.5, 2, 3, 3.5],
    [0, 1, 2.5, 3.5]
  ],
  // Conga/bongo patterns
  conga: [
    [0, 1, 2.5, 3],
    [0, 0.75, 1.5, 2.5, 3],
    [0, 1, 2, 3.5],
    [0, 0.5, 1.5, 2, 3]
  ],
  // Djembe patterns
  djembe: [
    [0, 1, 2, 3],
    [0, 0.5, 1.5, 2, 2.5, 3],
    [0, 1, 2.5, 3.5],
    [0, 0.75, 1.25, 2, 2.75, 3.25]
  ]
}
