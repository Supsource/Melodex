"""Read-only analysis utilities for generated Melodex projects."""

from analysis.musical_failure_analyzer import (
    CSV_COLUMNS,
    ProjectAnalysis,
    analyze_document,
    analysis_to_flat_row,
    iter_project_files,
    load_documents,
    summarize_failure_patterns,
    write_analyses_csv,
    write_pattern_summary_csv,
)

__all__ = [
    "CSV_COLUMNS",
    "ProjectAnalysis",
    "analyze_document",
    "analysis_to_flat_row",
    "iter_project_files",
    "load_documents",
    "summarize_failure_patterns",
    "write_analyses_csv",
    "write_pattern_summary_csv",
]
