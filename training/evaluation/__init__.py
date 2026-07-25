"""
Melodex AI evaluation framework.

Measures symbolic music models. Does not train. Does not generate music.
"""

from .metrics import (
    Metric,
    MetricBatch,
    MetricRegistry,
    CrossEntropyMetric,
    PerplexityMetric,
    TopKAccuracyMetric,
    default_metric_registry,
)
from .protocol import EvaluableModel, extract_logits
from .report import EvaluationReport, MetricValue
from .reporting import (
    format_console_report,
    log_report_tensorboard,
    report_to_json,
    write_report_json,
)
from .runner import evaluate, evaluate_dataloader, prepare_metric_batch
from .tracking import BestMetricState, BestMetricTracker

# Back-compat name
EvaluationSummary = EvaluationReport

__all__ = [
    "BestMetricState",
    "BestMetricTracker",
    "CrossEntropyMetric",
    "EvaluableModel",
    "EvaluationReport",
    "EvaluationSummary",
    "Metric",
    "MetricBatch",
    "MetricRegistry",
    "MetricValue",
    "PerplexityMetric",
    "TopKAccuracyMetric",
    "default_metric_registry",
    "evaluate",
    "evaluate_dataloader",
    "extract_logits",
    "format_console_report",
    "log_report_tensorboard",
    "prepare_metric_batch",
    "report_to_json",
    "write_report_json",
]
