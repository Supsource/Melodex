#!/usr/bin/env python3
"""Audit TES-1 synthetic shards before training. Exits 1 if diversity gates fail."""

from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from generation.tes1 import EVENT_REST, notes_by_role, validate_tes1_steps

AMFCG = ["Am", "F", "C", "G"]


def main() -> int:
    data = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "outputs" / "datasets" / "tansen_tes1_d2")
    splits = {}
    all_ex = []
    for split in ("train", "validation", "test"):
        raw = json.loads((data / f"{split}.json").read_text())
        splits[split] = raw["examples"]
        all_ex.extend(raw["examples"])
    ids = [e["documentId"] for e in all_ex]
    leak = (
        set(e["documentId"] for e in splits["train"])
        & set(e["documentId"] for e in splits["validation"])
    ) | (
        set(e["documentId"] for e in splits["train"])
        & set(e["documentId"] for e in splits["test"])
    )
    keys = Counter(str((e.get("plan") or {}).get("key")) for e in all_ex)
    genres = Counter(str((e.get("plan") or {}).get("genre")) for e in all_ex)
    bpms = Counter(int((e.get("plan") or {}).get("tempoBpm") or 0) for e in all_ex)
    bars = Counter(int((e.get("plan") or {}).get("bars") or 0) for e in all_ex)
    modes = Counter("minor" if "min" in str((e.get("plan") or {}).get("key") or "").lower() else "major" for e in all_ex)
    progs = Counter(tuple((e.get("plan") or {}).get("harmony", {}).get("progression") or []) for e in all_ex)
    sources = Counter(e.get("source") for e in all_ex)
    amfcg = sum(1 for e in all_ex if list((e.get("plan") or {}).get("harmony", {}).get("progression") or []) == AMFCG)
    step_lens = [len(e.get("steps") or []) for e in all_ex]
    invalid = 0
    mel_notes = []
    chord_notes = []
    rest_events = []
    intervals = Counter()
    pcs = Counter()
    leaps = 0
    n_int = 0
    for e in all_ex:
        ok, _ = validate_tes1_steps(e.get("steps") or [])
        if not ok:
            invalid += 1
        steps = e.get("steps") or []
        rest_events.append(sum(1 for s in steps if s[0] == EVENT_REST))
        by = notes_by_role(steps)
        m = by.get("melody") or []
        mel_notes.append(len(m))
        chord_notes.append(len(by.get("chords") or []))
        pitches = [n.pitch for n in m]
        for p in pitches:
            pcs[p % 12] += 1
        for i in range(len(pitches) - 1):
            d = abs(pitches[i + 1] - pitches[i])
            intervals[d] += 1
            n_int += 1
            if d >= 7:
                leaps += 1
    large_iv = leaps / max(1, n_int)
    mean_rests = sum(rest_events) / max(1, len(rest_events))
    mean_chords = sum(chord_notes) / max(1, len(chord_notes))
    report = {
        "n": len(all_ex),
        "uniqueIds": len(set(ids)),
        "duplicateIds": len(ids) - len(set(ids)),
        "idLeakage": sorted(leak),
        "splits": {k: len(v) for k, v in splits.items()},
        "sources": dict(sources),
        "keys": dict(keys),
        "modes": dict(modes),
        "genres": dict(genres),
        "bpmTop": bpms.most_common(12),
        "bars": dict(bars),
        "nProgressions": len(progs),
        "amfcgCount": amfcg,
        "amfcgPct": amfcg / max(1, len(all_ex)),
        "meanSteps": sum(step_lens) / max(1, len(step_lens)),
        "tokenApprox": sum(step_lens) * 8,
        "invalidTes1": invalid,
        "meanMelodyNotes": sum(mel_notes) / max(1, len(mel_notes)),
        "meanChordNotes": mean_chords,
        "meanRestEvents": mean_rests,
        "largeIntervalRate": large_iv,
        "intervalTop": intervals.most_common(8),
        "pcHist": dict(pcs),
        "topProgressions": [(list(k), v) for k, v in progs.most_common(8)],
    }
    out = data / "audit.json"
    out.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2)[:4000])
    failures = []
    if len(all_ex) < 5000:
        failures.append(f"n={len(all_ex)} < 5000")
    if report["uniqueIds"] != len(all_ex):
        failures.append("duplicate ids")
    if leak:
        failures.append("split leakage")
    if len(keys) < 8:
        failures.append(f"only {len(keys)} keys")
    if report["amfcgPct"] > 0.08:
        failures.append(f"Am-F-C-G fingerprint {report['amfcgPct']:.3f}")
    if len(progs) < 10:
        failures.append("too few progressions")
    if invalid:
        failures.append(f"invalid TES-1 {invalid}")
    if mean_rests < 2.0:
        failures.append(f"mean REST events {mean_rests:.2f} < 2")
    if large_iv > 0.25:
        failures.append(f"large-interval rate {large_iv:.3f} > 0.25")
    if mean_chords > 45:
        failures.append(f"mean chord notes {mean_chords:.1f} > 45")
    if set(sources) - {"first_party.synthetic"}:
        failures.append(f"non-synthetic sources {sources}")
    if failures:
        print("AUDIT FAIL", failures)
        return 1
    print("AUDIT PASS", out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
