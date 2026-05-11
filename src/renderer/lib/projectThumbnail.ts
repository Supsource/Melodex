import { TRACK_COLORS } from '@common/trackColors';
import type { MusicProject } from '@common/types';
import { getTrackClips } from '@common/tracks';

/** Timeline-style PNG thumbnail for recent-project cards (renderer / canvas). */
export async function renderProjectThumbnailPng(project: MusicProject): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    const width = 280;
    const height = 160;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      reject(new Error('Canvas 2D context unavailable.'));
      return;
    }

    ctx.fillStyle = '#14161a';
    ctx.fillRect(0, 0, width, height);

    const tracks = project.tracks.slice(0, 14);
    const rowHeight = height / Math.max(tracks.length, 1);

    const clipExtents = tracks.flatMap((t) =>
      getTrackClips(t).map((c) => c.startBar + c.lengthBars)
    );
    const maxBar = Math.max(
      8,
      project.durationBars ?? 32,
      ...clipExtents,
      1
    );

    tracks.forEach((track, index) => {
      const y = index * rowHeight + 1;
      const fill = track.color || TRACK_COLORS[track.type] || '#6b7280';

      for (const clip of getTrackClips(track)) {
        const x = ((clip.startBar - 1) / maxBar) * width;
        const clipWidth = Math.max(2, (clip.lengthBars / maxBar) * width);
        ctx.fillStyle = fill;
        ctx.fillRect(x, y + 2, clipWidth, rowHeight - 4);
      }
    });

    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to encode PNG thumbnail.'));
        }
      },
      'image/png',
      0.92
    );
  });
}

export async function projectThumbnailToUint8Array(project: MusicProject): Promise<Uint8Array> {
  const blob = await renderProjectThumbnailPng(project);
  return new Uint8Array(await blob.arrayBuffer());
}
