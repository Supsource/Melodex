# Melodex Phase 4.5 eval gate

Generated: 2026-09-09T13:18:23.132Z

## Verdict

**Phase 5: CLOSED.** Subjective Suno A/B is required and is not automated.

- Subjective Suno A/B is not scored. Phase 5 stays closed (expected).

## Deterministic checks

- Composition: PASS
- Mix Brain coverage: PASS
- Master reference: PASS
- EDM synth pack: PASS
- Drums not piano: PASS

## Overall

- Prompts: 20
- Failed: 0
- Avg notes / song: 1116.7
- Avg onset jitter (ms): 6.98
- Avg velocity stdev: 0.24
- Hook (chorus/drop) similarity: 0.566  (target 0.85 - 0.95)
- Mix Brain applied: 20/20
- Kick→bass sidechain: 20/20
- Avg synth-pack tracks: 1.9

## Regression

- No composition metric moved more than 5% vs the previous report.

## Per prompt

| id | genre | notes | jitter | vel std | hook sim | mix | sc | pack | drums | vibe | errors |
|----|-------|-------|--------|---------|----------|-----|----|------|-------|------|--------|
| lofi_1 | lofi | 1267 | 14.91 | 0.24 | 0.434 | Y | Y | 1 | drum_acoustic | lofi | - |
| lofi_2 | lofi | 1089 | 13 | 0.24 | 0.638 | Y | Y | 1 | drum_acoustic | lofi | - |
| lofi_3 | lofi | 1147 | 15.58 | 0.23 | 0.543 | Y | Y | 1 | drum_acoustic | lofi | - |
| lofi_4 | lofi | 913 | 12.52 | 0.24 | 0.722 | Y | Y | 1 | drum_acoustic | lofi | - |
| hiphop_1 | hiphop | 1071 | 7.44 | 0.24 | 0.478 | Y | Y | 2 | drum_acoustic | hiphop | - |
| hiphop_2 | hiphop | 1144 | 9.46 | 0.24 | 0.368 | Y | Y | 3 | drum_acoustic | hiphop | - |
| hiphop_3 | hiphop | 1135 | 7.4 | 0.25 | 0.814 | Y | Y | 2 | drum_acoustic | hiphop | - |
| hiphop_4 | hiphop | 1219 | 10.3 | 0.25 | 0.760 | Y | Y | 3 | drum_acoustic | hiphop | - |
| pop_1 | pop | 1012 | 4.24 | 0.24 | 0.459 | Y | Y | 2 | drum_acoustic | pop | - |
| pop_2 | pop | 1272 | 4.02 | 0.24 | 0.613 | Y | Y | 2 | drum_acoustic | pop | - |
| pop_3 | pop | 1198 | 4.49 | 0.25 | 0.307 | Y | Y | 2 | drum_acoustic | pop | - |
| pop_4 | pop | 859 | 4.36 | 0.25 | 0.130 | Y | Y | 2 | drum_acoustic | pop | - |
| edm_1 | edm | 1489 | 1.67 | 0.23 | 0.499 | Y | Y | 4 | drum_acoustic | edm | - |
| edm_2 | edm | 1454 | 1.73 | 0.24 | 0.771 | Y | Y | 4 | drum_acoustic | edm | - |
| edm_3 | edm | 1559 | 1.72 | 0.24 | 0.598 | Y | Y | 4 | drum_acoustic | edm | - |
| edm_4 | edm | 1860 | 2.46 | 0.23 | 0.921 | Y | Y | 5 | drum_acoustic | edm | - |
| cinema_1 | cinematic | 694 | 7.52 | 0.25 | 0.877 | Y | Y | 0 | drum_acoustic | cinematic | - |
| cinema_2 | cinematic | 694 | 7.27 | 0.25 | 0.175 | Y | Y | 0 | drum_acoustic | cinematic | - |
| cinema_3 | cinematic | 663 | 5.13 | 0.25 | 0.818 | Y | Y | 0 | drum_acoustic | cinematic | - |
| cinema_4 | cinematic | 594 | 4.34 | 0.24 | 0.402 | Y | Y | 0 | drum_acoustic | cinematic | - |
