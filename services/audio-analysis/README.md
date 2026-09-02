<p align="center">
  <img src="../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Audio Analysis Service

Python microservice for analyzing audio files using librosa.

## Features

- **Tempo Detection**: Detects BPM using librosa's beat tracking
- **Key Detection**: Analyzes chroma features to determine musical key
- **Beat Positions**: Returns precise beat timestamps
- **Bar Estimation**: Calculates estimated number of bars

## Installation

### Prerequisites

- Python 3.9+
- ffmpeg (required by librosa)

**Install ffmpeg:**

```bash
# macOS (Homebrew)
brew install ffmpeg

# Ubuntu/Debian
sudo apt install ffmpeg

# Windows
# Download from https://ffmpeg.org/download.html
```

### Install Dependencies

```bash
cd services/audio-analysis
pip install -r requirements.txt
```

## Usage

### As a Python Module

```python
from analyzer import AudioAnalyzer

analyzer = AudioAnalyzer()
result = analyzer.analyze("/path/to/audio.mp3")

print(result)
# {
#   "bpm": 92.0,
#   "key": "A minor",
#   "beats": [0.0, 0.65, 1.31, ...],
#   "bars": 64,
#   "duration": 166.4,
#   "sampleRate": 44100
# }
```

### Via Stdio (for Node.js integration)

```bash
echo '{"filePath": "/path/to/audio.mp3"}' | python3 main.py
```

Output:
```json
{"bpm": 92.0, "key": "A minor", "beats": [0.0, 0.65, ...], "bars": 64, "duration": 166.4, "sampleRate": 44100}
```

## Supported Formats

- MP3
- WAV
- FLAC
- M4A
- OGG
- Any format supported by librosa/ffmpeg

## Output Schema

| Field | Type | Description |
|-------|------|-------------|
| `bpm` | number | Detected tempo in beats per minute |
| `key` | string | Detected musical key (e.g., "C Major", "A minor") |
| `beats` | number[] | Beat positions in seconds |
| `bars` | number | Estimated number of bars |
| `duration` | number | Total audio duration in seconds |
| `sampleRate` | number | Audio sample rate in Hz |

## Error Handling

Errors are written to stderr as JSON:

```json
{"error": "File not found: /path/to/audio.mp3"}
```

Exit codes:
- `0`: Success
- `1`: Error (see stderr for details)
