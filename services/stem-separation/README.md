<p align="center">
  <img src="../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Stem Separation Service

Python microservice for audio source separation using Demucs.

## Features

- **Stem Separation**: Splits audio into drums, bass, vocals, and other stems
- **Progress Streaming**: Real-time progress updates via stdout
- **GPU Acceleration**: Automatically uses CUDA if available
- **Model Selection**: Choose between speed and quality

## Installation

### Prerequisites

- Python 3.9+
- ffmpeg (required by Demucs)
- CUDA (optional, for GPU acceleration)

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
cd services/stem-separation
pip install -r requirements.txt
```

## Usage

### As a Python Module

```python
from separator import StemSeparator

separator = StemSeparator()

for event in separator.separate('/path/to/audio.mp3', '/output/dir'):
    if event['type'] == 'progress':
        print(f"{event['progress']}% - {event['message']}")
    elif event['type'] == 'complete':
        print(f"Stems: {event['stems']}")
```

### Via Stdio (for Node.js integration)

```bash
echo '{"filePath": "/path/to/audio.mp3", "outputDir": "/output/dir"}' | python3 main.py
```

Output streams:
```json
{"type": "progress", "message": "Initializing Demucs model...", "progress": 0}
{"type": "progress", "message": "Separating instruments... 25%", "progress": 30}
{"type": "progress", "message": "Separating instruments... 50%", "progress": 50}
{"type": "progress", "message": "Separating instruments... 75%", "progress": 70}
{"type": "progress", "message": "Saving separated stems...", "progress": 95}
{"type": "complete", "message": "Stems separated successfully", "progress": 100, "stems": {...}}
```

## Models

| Model | Stems | Speed | Quality |
|-------|-------|-------|---------|
| `htdemucs` | drums, bass, vocals, other | Fast | Good |
| `htdemucs_ft` | drums, bass, vocals, other | Slow | Better |
| `htdemucs_6s` | drums, bass, guitar, piano, vocals, other | Medium | Good |

Specify with `"model": "htdemucs_ft"` in the request.

## Output

Stems are saved to:
```
{outputDir}/{model}/{original_filename}/
  drums.wav
  bass.wav
  vocals.wav
  other.wav
```

## Error Handling

Errors are written to stderr as JSON:

```json
{"error": "Demucs not found. Install with: pip install demucs"}
```

Exit codes:
- `0`: Success
- `1`: Error (see stderr for details)
