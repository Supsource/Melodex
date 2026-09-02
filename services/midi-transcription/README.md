<p align="center">
  <img src="../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# MIDI Transcription Service

Python microservice for converting audio stems to MIDI note sequences using Spotify Basic Pitch.

## Features

- **Basic Pitch Transcription**: Converts melodic audio (vocals, bass, harmony) to MIDI notes
- **Drum Detection**: Uses onset detection for drums with spectral classification
- **Progress Streaming**: Real-time progress updates via stdout
- **Fallback Support**: Works without Basic Pitch using librosa-based analysis

## Installation

### Prerequisites

- Python 3.9+
- ffmpeg (required by librosa and Basic Pitch)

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
cd services/midi-transcription
pip install -r requirements.txt
```

## Usage

### As a Python Module

```python
from transcriber import MidiTranscriber

transcriber = MidiTranscriber()

for event in transcriber.transcribe(
    stems={'drums': '/path/to/drums.wav', 'bass': '/path/to/bass.wav'},
    output_dir='/output/dir'
):
    if event['type'] == 'progress':
        print(f"{event['progress']}% - {event['message']}")
    elif event['type'] == 'complete':
        print(f"Results: {event['results']}")
```

### Via Stdio (for Node.js integration)

```bash
echo '{"stems": {"drums": "/path/to/drums.wav", "bass": "/path/to/bass.wav"}, "outputDir": "/tmp/melodex-midi"}' | python3 main.py
```

Output streams:
```json
{"type": "progress", "message": "Transcribing drums...", "progress": 0}
{"type": "progress", "message": "Drums transcribed: 128 notes", "progress": 25}
{"type": "progress", "message": "Transcribing bass...", "progress": 25}
{"type": "progress", "message": "Bass transcribed: 64 notes", "progress": 50}
{"type": "progress", "message": "Transcribing vocals...", "progress": 50}
{"type": "progress", "message": "Transcribing harmony...", "progress": 75}
{"type": "progress", "message": "Transcription complete", "progress": 100}
{"type": "complete", "results": {...}}
```

## Output Format

```json
{
  "drums": [
    {
      "pitch": 36,
      "midi": 36,
      "name": "kick",
      "time": 0.0,
      "duration": 0.2,
      "velocity": 0.8
    }
  ],
  "bass": [...],
  "vocals": [...],
  "other": [...]
}
```

## Drum Note Mapping

| MIDI | Name | Description |
|------|------|-------------|
| 36 | kick | Bass drum |
| 38 | snare | Snare drum |
| 42 | hihat | Closed hi-hat |
| 46 | hihat_o | Open hi-hat |
| 45 | tom1 | Low tom |
| 47 | tom2 | Mid tom |
| 50 | tom3 | High tom |
| 49 | crash | Crash cymbal |
| 51 | ride | Ride cymbal |

## Error Handling

Errors are written to stderr as JSON:

```json
{"error": "Basic Pitch not installed. Install with: pip install basic-pitch"}
```

Exit codes:
- `0`: Success
- `1`: Error (see stderr for details)
