"""JSON, console, and TensorBoard reporting for evaluation results."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

from .report import EvaluationReport


def report_to_json(report: EvaluationReport, *, indent: int = 2) -> str:
    """Machine-readable JSON (NaNs become null)."""

    def _sanitize(obj: Any) -> Any:
        if isinstance(obj, float) and (math.isnan(obj) or math.isinf(obj)):
            return None
        if isinstance(obj, dict):
            return {k: _sanitize(v) for k, v in obj.items()}
        if isinstance(obj, list):
            return [_sanitize(v) for v in obj]
        return obj

    return json.dumps(_sanitize(report.to_dict()), indent=indent, sort_keys=True) + "\n"


def write_report_json(report: EvaluationReport, path: str | Path) -> Path:
    out = Path(path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(report_to_json(report), encoding="utf-8")
    return out


def format_console_report(report: EvaluationReport) -> str:
    """Human-readable console summary."""
    lines = [
        f"EvaluationReport  split={report.split}",
        f"  batches={report.batches}  sequences={report.sequences}  tokens={report.tokens}",
        "  Core metrics:",
    ]
    for name, value in sorted(report.metrics.items()):
        if isinstance(value, float) and math.isnan(value):
            rendered = "n/a"
        else:
            rendered = f"{value:.6f}"
        lines.append(f"    {name}: {rendered}")

    if report.music_metrics:
        lines.append("  Music metrics (placeholders until decoders exist):")
        for name, value in sorted(report.music_metrics.items()):
            if value is None or (isinstance(value, float) and math.isnan(value)):
                rendered = "pending"
            else:
                rendered = f"{value:.6f}"
            lines.append(f"    {name}: {rendered}")

    if report.metadata:
        lines.append(f"  metadata: {report.metadata}")
    return "\n".join(lines)


def log_report_tensorboard(
    report: EvaluationReport,
    *,
    log_dir: str | Path,
    step: int = 0,
    prefix: str = "eval",
) -> None:
    """Write scalar metrics to TensorBoard."""
    try:
        from torch.utils.tensorboard import SummaryWriter
    except Exception:
        return

    writer = SummaryWriter(log_dir=str(log_dir))
    try:
        writer.add_scalar(f"{prefix}/batches", report.batches, step)
        writer.add_scalar(f"{prefix}/sequences", report.sequences, step)
        writer.add_scalar(f"{prefix}/tokens", report.tokens, step)
        for name, value in report.metrics.items():
            if isinstance(value, float) and not math.isnan(value):
                writer.add_scalar(f"{prefix}/{name}", value, step)
        writer.add_text(f"{prefix}/console", format_console_report(report), step)
    finally:
        writer.flush()
        writer.close()
