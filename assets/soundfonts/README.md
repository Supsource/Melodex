At runtime the renderer loads it lazily from `/soundfonts/MuseScore_General.sf3` through the SoundFont engine.

Optional additional banks supported by `soundfontEngine.ts`:

- `/soundfonts/GeneralUser_GS.sf2` (soundbank id: `generaluser-gs`, offset: 128)
- `/soundfonts/Sonatina_Symphonic.sf2` (soundbank id: `sonatina-symphonic`, offset: 256)
- `/soundfonts/Indian_Dhol_Tabla_Harmonium.sf2` (soundbank id: `indian-percussion`, offset: 384)

Sampler overrides can be added under:

- `/samples/piano/salamander/`
- `/samples/drums/sonatina/`
- `/samples/bass/vsco2/`
