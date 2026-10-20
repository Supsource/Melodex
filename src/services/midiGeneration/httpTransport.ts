import http from 'node:http';
import type { SidecarRequest, SidecarResponse } from './types';

/**
 * POST /generate to the sidecar with node:http. Not fetch: Node's fetch (undici) aborts a request that
 * has no response headers after 300s, and CPU/MPS generation can legitimately take longer.
 */
export function postGenerate(port: number, req: SidecarRequest, timeoutMs: number): Promise<SidecarResponse> {
  return new Promise((resolve) => {
    const body = JSON.stringify(req);
    const r = http.request(
      { host: '127.0.0.1', port, path: '/generate', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as SidecarResponse);
          } catch {
            resolve({ ok: false, error: `Text2MIDI returned an unreadable response (HTTP ${res.statusCode}).` });
          }
        });
      }
    );
    r.setTimeout(timeoutMs, () => r.destroy(new Error(`timed out after ${Math.round(timeoutMs / 1000)}s`)));
    r.on('error', (e) => resolve({ ok: false, error: `Text2MIDI request failed: ${e.message}` }));
    r.end(body);
  });
}
