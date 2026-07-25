# ProductionPlan

Stable contract between **any musical planner** and the **Project Foundation Model**.

```
Planner (Gemini / Anthropic / deterministic / …)
        ↓
  ProductionPlan
        ↓
Project Foundation Model → CorpusDocument
```

PFM must not import Gemini or other planner APIs — only this JSON shape.
