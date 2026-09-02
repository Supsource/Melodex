<p align="center">
  <img src="../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Melodex AI Evaluation Framework

Measures symbolic music models on Dataset Builder shards.

**Does not** train models. **Does not** generate music.

## API

```python
from evaluation import evaluate, format_console_report, write_report_json, BestMetricTracker

report = evaluate(model, dataset, split="validation", pad_id=0)
print(format_console_report(report))
write_report_json(report, "out/evaluation_report.json")
```

Models must implement `EvaluableModel`: `forward(...) -> {"logits": Tensor[B, T, V]}`.

## Metrics

| Metric | Status |
|--------|--------|
| cross_entropy | implemented |
| perplexity | implemented |
| top_1_accuracy | implemented |
| top_5_accuracy | implemented |
| chord / rhythm / note / velocity / timing / structural | placeholder interfaces |

Register custom metrics via `MetricRegistry.register(...)`.

## Reporting

- JSON: `report_to_json` / `write_report_json`
- Console: `format_console_report`
- TensorBoard: `log_report_tensorboard`

## Checkpoints

`BestMetricTracker` records:

- best validation loss (CE)
- best perplexity
- optional custom metric (`best_custom_metric` in config)
