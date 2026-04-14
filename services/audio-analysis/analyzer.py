"""
Audio analyzer using librosa for tempo, key, and beat detection.
"""

import os
from typing import Any

import librosa
import numpy as np


# Musical keys for key detection
MAJOR_KEYS = [
    "C Major",
    "C# Major",
    "D Major",
    "D# Major",
    "E Major",
    "F Major",
    "F# Major",
    "G Major",
    "G# Major",
    "A Major",
    "A# Major",
    "B Major",
]
MINOR_KEYS = [
    "C Minor",
    "C# Minor",
    "D Minor",
    "D# Minor",
    "E Minor",
    "F Minor",
    "F# Minor",
    "G Minor",
    "G# Minor",
    "A Minor",
    "A# Minor",
    "B Minor",
]


class AudioAnalyzer:
    """Analyzes audio files to extract musical features."""

    def analyze(self, file_path: str) -> dict[str, Any]:
        """
        Analyze an audio file and return musical features.

        Args:
            file_path: Path to the audio file (mp3, wav, flac, m4a)

        Returns:
            Dictionary containing bpm, key, beats, bars, duration, sample_rate
        """
        if not os.path.exists(file_path):
            raise FileNotFoundError(f"Audio file not found: {file_path}")

        # Load audio with native sample rate for analysis
        y, sr = librosa.load(file_path, sr=None, mono=True)

        # Get duration and sample rate
        duration = librosa.get_duration(y=y, sr=sr)
        sample_rate = int(sr)

        # Detect tempo and beats
        tempo, beats = librosa.beat.beat_track(y=y, sr=sr)

        # Convert beat frames to time positions (in seconds)
        beat_times = librosa.frames_to_time(beats, sr=sr)

        # Detect musical key
        key = self._detect_key(y, sr)

        # Calculate estimated bars (assuming 4 beats per bar)
        beats_per_bar = 4
        total_beats = len(beat_times)
        bars = max(1, int(total_beats / beats_per_bar))

        return {
            "bpm": round(float(tempo), 1),
            "key": key,
            "beats": [round(float(t), 3) for t in beat_times],
            "bars": bars,
            "duration": round(duration, 2),
            "sampleRate": sample_rate,
        }

    def _detect_key(self, y: np.ndarray, sr: int) -> str:
        """
        Detect the musical key using chroma features.

        Uses chroma CQT to analyze pitch content and determine
        the most likely key (major or minor).
        """
        # Compute chroma features (12 pitch classes)
        chroma = librosa.feature.chroma_cqt(y=y, sr=sr)

        # Aggregate chroma features over time
        chroma_mean = np.mean(chroma, axis=1)

        # Template matching for major and minor keys
        # Major: [1,0,1,0,1,1,0,1,0,1,0,1] (W-W-H-W-W-W-H)
        # Minor: [1,0,1,1,0,1,0,1,1,0,1,0] (W-H-W-W-H-W-W)
        major_template = np.array(
            [6.35, 2.03, 3.45, 2.03, 4.38, 5.19, 2.03, 6.35, 3.45, 2.03, 4.38, 5.19]
        )
        minor_template = np.array(
            [6.33, 2.03, 3.45, 4.38, 2.03, 5.19, 2.03, 6.33, 3.45, 4.38, 2.03, 5.19]
        )

        # Normalize templates
        major_template = major_template / np.sum(major_template)
        minor_template = minor_template / np.sum(minor_template)

        # Compute correlations with chroma
        major_corrs = np.correlate(chroma_mean, major_template, mode="full")
        minor_corrs = np.correlate(chroma_mean, minor_template, mode="full")

        # Find best key for major and minor
        major_best = int(np.argmax(major_corrs))
        minor_best = int(np.argmax(minor_corrs))

        # Adjust for circular correlation offset
        major_key_idx = (major_best - 11) % 12
        minor_key_idx = (minor_best - 11) % 12

        # Determine if major or minor based on correlation strength
        major_strength = major_corrs[major_best]
        minor_strength = minor_corrs[minor_best]

        if major_strength >= minor_strength:
            return MAJOR_KEYS[major_key_idx]
        else:
            return MINOR_KEYS[minor_key_idx]

    def generate_waveform(self, y: np.ndarray, num_samples: int = 100) -> list[float]:
        """
        Generate a simplified waveform for visualization.

        Args:
            y: Audio time series
            num_samples: Number of samples in output

        Returns:
            List of normalized amplitude values
        """
        # Calculate samples per bucket
        samples_per_bucket = len(y) // num_samples

        if samples_per_bucket == 0:
            return [0.0] * num_samples

        # Downsample by taking max absolute value in each bucket
        waveform = []
        for i in range(num_samples):
            start = i * samples_per_bucket
            end = min(start + samples_per_bucket, len(y))
            chunk = y[start:end]
            if len(chunk) > 0:
                max_val = float(np.max(np.abs(chunk)))
                waveform.append(round(max_val, 3))
            else:
                waveform.append(0.0)

        return waveform
