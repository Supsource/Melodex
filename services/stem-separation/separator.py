"""
Stem separator using Demucs for audio source separation.
"""

import json
import os
import re
import subprocess
import threading
from pathlib import Path
from typing import Generator


class StemSeparator:
    """Separates audio files into instrument stems using Demucs."""

    FOUR_STEMS = ["drums", "bass", "vocals", "other"]
    SIX_STEMS = ["drums", "bass", "guitar", "piano", "vocals", "other"]

    def __init__(self, model: str = "htdemucs"):
        """
        Initialize the stem separator.

        Args:
            model: Demucs model to use. Options:
                - 'htdemucs': Default 4-stem model (fastest)
                - 'htdemucs_ft': Fine-tuned model (better quality, slower)
                - 'htdemucs_6s': 6-stem model (drums, bass, guitar, piano, vocals, other)
        """
        self.model = model
        self.stem_names = self.SIX_STEMS if model == "htdemucs_6s" else self.FOUR_STEMS

    def separate(
        self, input_path: str, output_dir: str, progress_callback=None
    ) -> Generator[dict, None, dict]:
        """
        Separate an audio file into stems using Demucs with --two-stems=vocals.

        Args:
            input_path: Path to the input audio file
            output_dir: Directory to save separated stems
            progress_callback: Optional callback for progress updates

        Yields:
            Progress events as dictionaries with 'type', 'message', and 'progress' keys

        Returns:
            Final result dictionary with stem paths
        """
        import sys

        print(f"Python executable: {sys.executable}", flush=True)
        print(f"Python version: {sys.version}", flush=True)

        if not os.path.exists(input_path):
            yield {"type": "error", "message": f"Input file not found: {input_path}"}
            return

        os.makedirs(output_dir, exist_ok=True)

        yield {
            "type": "progress",
            "message": "Initializing Demucs model...",
            "progress": 0,
        }

        cmd = self._build_command(input_path, output_dir)
        print(f"Demucs command: {' '.join(cmd)}", flush=True)

        yield {
            "type": "progress",
            "message": "Loading audio and running separation...",
            "progress": 5,
        }

        try:
            process = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )

            stderr_lines = []

            def capture_stderr():
                if process.stderr:
                    for line in process.stderr:
                        try:
                            decoded = line.decode("utf-8", errors="replace")
                            stderr_lines.append(decoded)
                        except:
                            pass

            stderr_thread = threading.Thread(target=capture_stderr)
            stderr_thread.start()

            stdout_bytes, _ = process.communicate()
            stderr_thread.join(timeout=2)

            stdout = (
                stdout_bytes.decode("utf-8", errors="replace") if stdout_bytes else ""
            )
            stderr = "".join(stderr_lines)

            if process.returncode != 0:
                full_error = stderr if stderr else "Unknown error"
                yield {
                    "type": "error",
                    "message": f"Demucs failed with code {process.returncode}.\n"
                    f"Full stderr:\n{full_error}\n\n"
                    f"Ensure Demucs is installed: pip3 install demucs",
                    "progress": 0,
                }
                return

        except FileNotFoundError as e:
            yield {
                "type": "error",
                "message": f"Demucs command not found: {str(e)}\n"
                f"Please install with: pip3 install demucs",
                "progress": 0,
            }
            return
        except Exception as e:
            import traceback

            yield {
                "type": "error",
                "message": f"Separation failed: {str(e)}\n{traceback.format_exc()}",
                "progress": 0,
            }
            return

        yield {
            "type": "progress",
            "message": "Locating output files...",
            "progress": 95,
        }

        stem_paths = self._find_stem_paths(input_path, output_dir)

        print(f"Stem paths found: {stem_paths}", flush=True)

        missing_stems = [name for name, path in stem_paths.items() if not path]
        if missing_stems:
            yield {
                "type": "error",
                "message": f"Demucs completed but missing stems: {', '.join(missing_stems)}.\n"
                f"Expected location: {os.path.join(output_dir, self.model, Path(input_path).stem)}",
                "progress": 0,
            }
            return

        yield {"type": "progress", "message": "Separation complete", "progress": 100}

        yield {
            "type": "complete",
            "message": "Stems separated successfully",
            "progress": 100,
            "stems": stem_paths,
        }

    def _build_command(self, input_path: str, output_dir: str) -> list[str]:
        """Build the Demucs command for full 4-stem separation using python3 -m demucs."""
        return [
            "python3",
            "-m",
            "demucs",
            "-n",
            self.model,
            "-o",
            output_dir,
            input_path,
        ]

    def _parse_demucs_output(
        self,
        process: subprocess.Popen,
        progress_callback,
        input_path: str,
        output_dir: str,
    ):
        """Parse Demucs stderr output for progress updates."""
        if process.stderr is None:
            return

        current_progress = 5

        try:
            for line_bytes in process.stderr:
                try:
                    line = line_bytes.decode("utf-8", errors="replace").strip()
                except:
                    continue

                if "Loading model" in line or "Loading" in line:
                    if progress_callback:
                        progress_callback(
                            {
                                "type": "progress",
                                "message": "Loading separation model...",
                                "progress": 10,
                            }
                        )
                    current_progress = 10

                elif (
                    "Separating" in line
                    or "Processing" in line
                    or "separating" in line
                    or "separate" in line.lower()
                ):
                    match = re.search(r"(\d+)%", line)
                    if match:
                        pct = int(match.group(1))
                        demucs_progress = 10 + int(pct * 0.7)
                        current_progress = demucs_progress
                        if progress_callback:
                            progress_callback(
                                {
                                    "type": "progress",
                                    "message": f"Separating instruments... {pct}%",
                                    "progress": demucs_progress,
                                }
                            )
                    else:
                        if progress_callback:
                            progress_callback(
                                {
                                    "type": "progress",
                                    "message": "Separating instruments...",
                                    "progress": current_progress,
                                }
                            )

                elif "Saving" in line or "saving" in line:
                    current_progress = 85
                    if progress_callback:
                        progress_callback(
                            {
                                "type": "progress",
                                "message": "Saving separated stems...",
                                "progress": 85,
                            }
                        )

                elif "Error" in line or "error" in line.lower():
                    print(f"Demucs error: {line}", flush=True)
        except Exception as e:
            print(f"Error parsing demucs output: {e}", flush=True)

    def _find_stem_paths(self, input_path: str, output_dir: str) -> dict[str, str]:
        """Find the generated stem file paths after Demucs separation."""
        stems = {}

        base_name = Path(input_path).stem

        potential_dirs = [
            os.path.join(output_dir, self.model, base_name),
            os.path.join(output_dir, base_name),
            output_dir,
        ]

        found_dir = None
        for potential_dir in potential_dirs:
            if os.path.exists(potential_dir):
                found_dir = potential_dir
                print(f"Found stems directory: {found_dir}", flush=True)
                break

        if not found_dir:
            print(f"Stems directory not found. Searched: {potential_dirs}", flush=True)
            for stem_name in self.stem_names:
                stems[stem_name] = ""
            return stems

        for stem_name in self.stem_names:
            stem_path = os.path.join(found_dir, f"{stem_name}.wav")
            if os.path.exists(stem_path):
                stems[stem_name] = os.path.abspath(stem_path)
                print(f"Found stem: {stem_name}", flush=True)
            else:
                stems[stem_name] = ""
                print(f"Missing stem: {stem_name} at {stem_path}", flush=True)

        return stems
