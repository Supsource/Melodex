#!/usr/bin/env python3
"""
Melodex Stem Separation - Main Entry Point

Receives separation requests via stdin and streams progress/results to stdout.

Protocol:
- Input: Single line JSON with 'filePath' and 'outputDir' fields
- Output: Multiple lines of JSON progress events followed by final result
- Errors: Single line JSON with 'error' field written to stderr
"""

import json
import sys
from pathlib import Path

from separator import StemSeparator


def main() -> None:
    """Main entry point for the stem separation microservice."""
    print(f"Stem Separation Service - Python: {sys.executable}", flush=True)
    print(f"Python version: {sys.version}", flush=True)

    try:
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
        output_dir = request.get("outputDir")

        if not file_path:
            error_response = {"error": "Missing 'filePath' field"}
            print(json.dumps(error_response), file=sys.stderr, flush=True)
            sys.exit(1)

        if not output_dir:
            error_response = {"error": "Missing 'outputDir' field"}
            print(json.dumps(error_response), file=sys.stderr, flush=True)
            sys.exit(1)

        if not Path(file_path).is_file():
            error_response = {"error": f"File not found: {file_path}"}
            print(json.dumps(error_response), file=sys.stderr, flush=True)
            sys.exit(1)

        model = request.get("model", "htdemucs")
        print(f"Demucs model: {model}", flush=True)
        if model == "htdemucs_6s":
            print(
                "Expected stems: drums, bass, guitar, piano, vocals, other",
                flush=True,
            )
        else:
            print("Expected stems: drums, bass, vocals, other", flush=True)

        separator = StemSeparator(model=model)

        for event in separator.separate(file_path, output_dir):
            print(json.dumps(event), flush=True)

            if event.get("type") == "error":
                sys.exit(1)
            if event.get("type") == "complete":
                break

    except KeyboardInterrupt:
        print(json.dumps({"error": "Interrupted"}), file=sys.stderr, flush=True)
        sys.exit(1)
    except Exception as e:
        error_response = {"error": str(e)}
        print(json.dumps(error_response), file=sys.stderr, flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
