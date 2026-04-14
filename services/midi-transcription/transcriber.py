"""
MIDI transcriber using Spotify Basic Pitch.
"""

import os
import json
from pathlib import Path
from typing import Any, Generator

try:
    import numpy as np

    NUMPY_AVAILABLE = True
except ImportError:
    NUMPY_AVAILABLE = False
    np = None

try:
    from basic_pitch.inference import predict

    BASIC_PITCH_AVAILABLE = True
except ImportError:
    BASIC_PITCH_AVAILABLE = False

try:
    import librosa

    LIBROSA_AVAILABLE = True
except ImportError:
    LIBROSA_AVAILABLE = False


def convert_numpy(obj):
    """Recursively convert numpy types to native Python types for JSON serialization."""
    if not NUMPY_AVAILABLE or np is None:
        return obj

    if isinstance(obj, np.generic):
        return obj.item()

    if isinstance(obj, np.ndarray):
        return obj.tolist()

    if isinstance(obj, dict):
        return {k: convert_numpy(v) for k, v in obj.items()}

    if isinstance(obj, list):
        return [convert_numpy(v) for v in obj]

    return obj


class MidiTranscriber:
    """Transcribes audio files to MIDI notes using Basic Pitch."""

    DRUM_NOTE_MAP = {
        36: "kick",  # Bass drum
        38: "snare",  # Snare
        42: "hihat",  # Closed hi-hat
        46: "hihat_o",  # Open hi-hat
        45: "tom1",  # Low tom
        47: "tom2",  # Mid tom
        50: "tom3",  # High tom
        49: "crash",  # Crash cymbal
        51: "ride",  # Ride cymbal
    }

    def __init__(self):
        self.progress_callback = None

    def transcribe(
        self, stems: dict[str, str], output_dir: str, progress_callback=None
    ) -> Generator[dict, None, dict]:
        """
        Transcribe all stems to MIDI notes.

        Args:
            stems: Dictionary of stem type to file path
            output_dir: Directory to save MIDI files
            progress_callback: Optional callback for progress updates

        Yields:
            Progress events

        Returns:
            Dictionary with transcribed notes per stem type
        """
        self.progress_callback = progress_callback
        os.makedirs(output_dir, exist_ok=True)

        results = {}

        stem_order = ["drums", "bass", "vocals", "other"]
        total_stems = len([s for s in stem_order if stems.get(s)])

        for idx, stem_type in enumerate(stem_order):
            stem_path = stems.get(stem_type)
            if not stem_path or not os.path.exists(stem_path):
                continue

            yield self._emit_progress(
                f"Transcribing {stem_type}...",
                self._calculate_progress(idx, total_stems),
            )

            if stem_type == "drums":
                notes = self._transcribe_drums(stem_path)
            else:
                notes = self._transcribe_melodic(stem_path)

            results[stem_type] = notes

            yield self._emit_progress(
                f"{stem_type.capitalize()} transcribed: {len(notes)} notes",
                self._calculate_progress(idx + 1, total_stems),
            )

        yield self._emit_progress("Transcription complete", 100)

        yield {"type": "complete", "results": results}

    def _transcribe_melodic(self, audio_path: str) -> list[dict]:
        """Transcribe melodic audio using Basic Pitch."""
        if not BASIC_PITCH_AVAILABLE:
            return self._fallback_transcription(audio_path)

        try:
            _, midi_data, _ = predict(audio_path)
            notes = []

            for instrument in midi_data.instruments:
                if instrument.is_drum:
                    continue

                for note in instrument.notes:
                    notes.append(
                        {
                            "pitch": note.pitch,
                            "midi": note.pitch,
                            "name": self._midi_to_name(note.pitch),
                            "time": float(note.start),
                            "duration": float(note.end - note.start),
                            "velocity": note.velocity / 127.0,
                        }
                    )

            notes.sort(key=lambda n: n["time"])
            return notes

        except Exception as e:
            return self._fallback_transcription(audio_path)

    def _transcribe_drums(self, audio_path: str) -> list[dict]:
        """Transcribe drums using onset detection."""
        if not LIBROSA_AVAILABLE:
            return self._fallback_drum_transcription(audio_path)

        try:
            y, sr = librosa.load(audio_path, sr=22050, mono=True)

            onset_env = librosa.onset.onset_strength(y=y, sr=sr)
            onsets = librosa.onset.onset_detect(
                onset_envelope=onset_env, sr=sr, hop_length=512
            )

            onset_times = librosa.frames_to_time(onsets, sr=sr, hop_length=512)

            notes = []
            for i, onset_time in enumerate(onset_times):
                onset_energy = (
                    onset_env[onsets[i]] if onsets[i] < len(onset_env) else 0.5
                )
                velocity = min(1.0, max(0.3, onset_energy / 10.0))

                note_type = self._classify_drum_onset(y, sr, int(onsets[i]))

                notes.append(
                    {
                        "pitch": note_type,
                        "midi": note_type,
                        "name": self.DRUM_NOTE_MAP.get(note_type, "drum"),
                        "time": float(onset_time),
                        "duration": 0.2,
                        "velocity": velocity,
                    }
                )

            notes.sort(key=lambda n: n["time"])
            return notes

        except Exception as e:
            return self._fallback_drum_transcription(audio_path)

    def _classify_drum_onset(self, y, sr: int, onset_frame: int) -> int:
        """Classify drum type based on spectral characteristics."""
        if not NUMPY_AVAILABLE or np is None:
            return 36

        frame_length = 2048
        hop_length = 512

        start_sample = onset_frame * hop_length
        end_sample = min(start_sample + frame_length, len(y))

        if end_sample <= start_sample:
            return 36

        chunk = y[start_sample:end_sample]
        if len(chunk) < 100:
            return 36

        try:
            spectral_centroid = float(
                np.mean(librosa.feature.spectral_centroid(y=chunk, sr=sr)[0])
            )
            rms_energy = float(np.sqrt(np.mean(chunk**2)))
        except Exception:
            return 36

        if spectral_centroid < 200 and rms_energy > 0.1:
            return 36
        elif 200 < spectral_centroid < 4000:
            return 38
        elif spectral_centroid > 6000:
            return 42
        else:
            return 36

    def _midi_to_name(self, midi: int) -> str:
        """Convert MIDI note number to note name."""
        note_names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
        octave = (midi // 12) - 1
        note = note_names[midi % 12]
        return f"{note}{octave}"

    def _fallback_transcription(self, audio_path: str) -> list[dict]:
        """Fallback transcription when Basic Pitch is unavailable."""
        if not LIBROSA_AVAILABLE:
            return self._simple_fallback(audio_path)

        try:
            y, sr = librosa.load(audio_path, sr=22050, mono=True)
            tempo, beats = librosa.beat.beat_track(y=y, sr=sr)
            beat_times = librosa.frames_to_time(beats, sr=sr)

            notes = []
            for i, bt in enumerate(beat_times):
                chroma = librosa.feature.chroma_cqt(
                    y=y[int(bt * sr) : int((bt + 0.5) * sr)], sr=sr
                )
                if NUMPY_AVAILABLE and np is not None:
                    chroma_mean = np.mean(chroma, axis=1)
                else:
                    chroma_mean = chroma.mean(axis=1)
                pitch_class = int(chroma_mean.argmax())
                midi_note = pitch_class + 60

                notes.append(
                    {
                        "pitch": pitch_class,
                        "midi": midi_note,
                        "name": self._midi_to_name(midi_note),
                        "time": float(bt),
                        "duration": 0.3,
                        "velocity": 0.7,
                    }
                )

            return notes

        except Exception:
            return self._simple_fallback(audio_path)

    def _fallback_drum_transcription(self, audio_path: str) -> list[dict]:
        """Fallback drum transcription."""
        try:
            if LIBROSA_AVAILABLE:
                y, sr = librosa.load(audio_path, sr=22050, mono=True)
                onset_env = librosa.onset.onset_strength(y=y, sr=sr)
                onsets = librosa.onset.onset_detect(
                    onset_envelope=onset_env, sr=sr, hop_length=512
                )
                onset_times = librosa.frames_to_time(onsets, sr=sr, hop_length=512)

                notes = []
                for ot in onset_times:
                    notes.append(
                        {
                            "pitch": 36,
                            "midi": 36,
                            "name": "kick",
                            "time": float(ot),
                            "duration": 0.2,
                            "velocity": 0.8,
                        }
                    )

                return notes
        except Exception:
            pass

        return [
            {
                "pitch": 36,
                "midi": 36,
                "name": "kick",
                "time": 0.0,
                "duration": 0.2,
                "velocity": 0.8,
            }
        ]

    def _simple_fallback(self, audio_path: str) -> list[dict]:
        """Simple fallback with basic note."""
        return [
            {
                "pitch": 60,
                "midi": 60,
                "name": "C4",
                "time": 0.0,
                "duration": 1.0,
                "velocity": 0.7,
            }
        ]

    def _calculate_progress(self, current: int, total: int) -> int:
        """Calculate progress percentage."""
        if total == 0:
            return 100
        return int((current / total) * 100)

    def _emit_progress(self, message: str, progress: int) -> dict:
        """Emit a progress event."""
        event = {"type": "progress", "message": message, "progress": progress}
        if self.progress_callback:
            self.progress_callback(event)
        return event
