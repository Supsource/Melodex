#!/usr/bin/env python3
"""
Melodex MIDI Transcription - Main Entry Point

Receives transcription requests via stdin and streams progress/results to stdout.

Protocol:
- Input: Single line JSON with 'stems' and 'outputDir' fields
- Output: Multiple lines of JSON progress events followed by final result
- Errors: Single line JSON with 'error' field written to stderr
"""

import json
import sys
from pathlib import Path

from transcriber import MidiTranscriber


def convert_numpy(obj):
    """Recursively convert numpy types to native Python types for JSON serialization."""
    import numpy as np

    if isinstance(obj, np.generic):
        return obj.item()

    if isinstance(obj, np.ndarray):
        return obj.tolist()

    if isinstance(obj, dict):
        return {k: convert_numpy(v) for k, v in obj.items()}

    if isinstance(obj, list):
        return [convert_numpy(v) for v in obj]

    return obj


def main() -> None:
    """Main entry point for the MIDI transcription microservice."""
    transcriber = None

    try:
        line = sys.stdin.readline().strip()

        if not line:
            error_response = {
                "success": False,
                "error": "No input received",
                "message": "No input received",
            }
            print(json.dumps(error_response), file=sys.stderr, flush=True)
            sys.exit(1)

        try:
            request = json.loads(line)
        except json.JSONDecodeError as e:
            error_response = {
                "success": False,
                "error": "Invalid JSON",
                "message": str(e),
            }
            print(json.dumps(error_response), file=sys.stderr, flush=True)
            sys.exit(1)

        stems = request.get("stems", {})
        output_dir = request.get("outputDir", "/tmp/melodex-midi")

        if not stems:
            error_response = {
                "success": False,
                "error": "Missing stems",
                "message": "No stems provided",
            }
            print(json.dumps(error_response), file=sys.stderr, flush=True)
            sys.exit(1)

        for key, path in stems.items():
            if path and not Path(path).is_file():
                error_response = {
                    "success": False,
                    "error": "Stem not found",
                    "message": f"Stem file not found: {path}",
                }
                print(json.dumps(error_response), file=sys.stderr, flush=True)
                sys.exit(1)

        transcriber = MidiTranscriber()

        results = None
        for event in transcriber.transcribe(stems, output_dir):
            event = convert_numpy(event)
            print(json.dumps(event), flush=True)
            sys.stdout.flush()

            if event.get("type") == "complete":
                results = event.get("results", {})
                break
            elif event.get("type") == "error":
                error_response = {
                    "success": False,
                    "error": "Transcription error",
                    "message": event.get("message", "Unknown error"),
                }
                print(json.dumps(error_response), file=sys.stderr, flush=True)
                sys.exit(1)

        if results is None:
            error_response = {
                "success": False,
                "error": "No results",
                "message": "Transcription did not produce results",
            }
            print(json.dumps(error_response), file=sys.stderr, flush=True)
            sys.exit(1)

        print(
            json.dumps({"success": True, "results": convert_numpy(results)}), flush=True
        )
        sys.stdout.flush()

    except KeyboardInterrupt:
        print(
            json.dumps(
                {
                    "success": False,
                    "error": "Interrupted",
                    "message": "Process interrupted",
                }
            ),
            file=sys.stderr,
            flush=True,
        )
        sys.exit(1)
    except Exception as e:
        import traceback

        error_msg = str(e)
        tb_msg = traceback.format_exc()
        print(
            json.dumps(
                {
                    "success": False,
                    "error": "Exception",
                    "message": f"{error_msg}\n{tb_msg}",
                }
            ),
            file=sys.stderr,
            flush=True,
        )
        sys.exit(1)


if __name__ == "__main__":
    main()
