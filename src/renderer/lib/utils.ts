import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    minute: '2-digit'
  }).format(new Date(value));
}

export async function generateWaveformData(
  audioData: Uint8Array,
  numSamples: number = 100
): Promise<number[]> {
  try {
    const audioContext = new AudioContext();
    const arrayBuffer = audioData.buffer.slice(
      audioData.byteOffset,
      audioData.byteOffset + audioData.byteLength
    ) as ArrayBuffer;
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
    
    const channelData = audioBuffer.getChannelData(0);
    const samples = audioBuffer.length;
    const blockSize = Math.floor(samples / numSamples);
    const peaks: number[] = [];
    
    for (let i = 0; i < numSamples; i++) {
      const start = i * blockSize;
      const end = Math.min(start + blockSize, samples);
      let max = 0;
      
      for (let j = start; j < end; j++) {
        const sample = channelData[j];
        if (sample !== undefined) {
          const abs = Math.abs(sample);
          if (abs > max) max = abs;
        }
      }
      
      peaks.push(max);
    }
    
    await audioContext.close();
    
    const maxPeak = Math.max(...peaks, 0.01);
    return peaks.map(p => p / maxPeak);
  } catch (error) {
    console.warn('[Waveform] Failed to generate waveform:', error);
    return Array.from({ length: numSamples }, (_, i) => 0.3 + Math.sin(i * 0.3) * 0.2);
  }
}

