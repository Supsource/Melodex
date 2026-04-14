#!/usr/bin/env python3
"""
Melodex Audio Analysis - Main Entry Point

This microservice receives audio file paths via stdin and returns
analysis results as JSON on stdout.

Protocol:
- Input: Single line JSON with "filePath" field
- Output: Single line JSON with analysis results
- Errors: Single line JSON with "error" field written to stderr
"""

import json
import sys
from pathlib import Path

from analyzer import AudioAnalyzer


def main() -> None:
    """Main entry point for the audio analysis microservice."""
    try:
        # Read input from stdin (single line JSON)
        line = sys.stdin.readline().strip()

        if not line:
            error_response = {"error": "No input received"}
            print(json.dumps(error_response), file=sys.stderr, flush=True)
            sys.exit(1)

        try:
            request = json.loads(line)
        except json.JSONDecodeError as e:
            error_response = {"error": f"Invalid JSON: {str(e)}"}
            print(json.dumps(error_response), file=sys.stderr, flush=True)
            sys.exit(1)

        file_path = request.get("filePath")

        if not file_path:
            error_response = {"error": "Missing 'filePath' field"}
            print(json.dumps(error_response), file=sys.stderr, flush=True)
            sys.exit(1)

        # Verify file exists
        if not Path(file_path).is_file():
            error_response = {"error": f"File not found: {file_path}"}
            print(json.dumps(error_response), file=sys.stderr, flush=True)
            sys.exit(1)

        # Analyze the audio file
        analyzer = AudioAnalyzer()
        result = analyzer.analyze(file_path)

        # Output result as JSON to stdout
        print(json.dumps(result), flush=True)

    except Exception as e:
        error_response = {"error": str(e)}
        print(json.dumps(error_response), file=sys.stderr, flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
