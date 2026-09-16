import { createServer, type Server } from 'node:http';

export const AUTH_LOOPBACK_PORTS = [47821, 47822, 47823] as const;
export const AUTH_LOOPBACK_PATH = '/melodex-auth';

export function loopbackAuthHref(code: string, port: number): string {
  const params = new URLSearchParams({ code });
  return `http://127.0.0.1:${port}${AUTH_LOOPBACK_PATH}?${params.toString()}`;
}

function corsHeaders(): Record<string, string> {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-private-network': 'true'
  };
}

function htmlPage(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${title}</title>
    <style>
      body { font-family: ui-sans-serif, system-ui, sans-serif; background: #050505; color: #e7e5e4; display: grid; min-height: 100vh; place-items: center; }
      p { max-width: 28rem; text-align: center; }
    </style>
  </head>
  <body><p>${body}</p></body>
</html>`;
}

export function parseLoopbackAuthCode(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
      return null;
    }
    if (parsed.pathname.replace(/\/+$/, '') !== AUTH_LOOPBACK_PATH) {
      return null;
    }
    const code = parsed.searchParams.get('code')?.trim() ?? '';
    return code.length > 0 ? code : null;
  } catch {
    return null;
  }
}

export async function startAuthLoopbackServer(options: {
  onCode: (code: string) => void;
}): Promise<{ port: number; close: () => Promise<void> } | null> {
  for (const port of AUTH_LOOPBACK_PORTS) {
    const started = await listenOnPort(port, options.onCode);
    if (started) {
      return started;
    }
  }
  console.warn('[auth] loopback ports in use; browser fallback may not reach this window');
  return null;
}

function listenOnPort(
  port: number,
  onCode: (code: string) => void
): Promise<{ port: number; close: () => Promise<void> } | null> {
  return new Promise((resolve) => {
    const server: Server = createServer((req, res) => {
      const headers = corsHeaders();
      if (req.method === 'OPTIONS') {
        res.writeHead(204, headers);
        res.end();
        return;
      }
      if (req.method !== 'GET' || !req.url) {
        res.writeHead(405, headers);
        res.end();
        return;
      }
      const code = parseLoopbackAuthCode(`http://127.0.0.1:${port}${req.url}`);
      if (!code) {
        res.writeHead(404, { ...headers, 'content-type': 'text/html; charset=utf-8' });
        res.end(htmlPage('Not found', 'This is the Melodex Studio sign-in helper.'));
        return;
      }
      onCode(code);
      res.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' });
      res.end(htmlPage('Signed in', 'You can return to Melodex Studio. This tab can be closed.'));
    });

    server.once('error', () => {
      resolve(null);
    });
    server.listen(port, '127.0.0.1', () => {
      resolve({
        port,
        close: () =>
          new Promise((closeResolve) => {
            server.close(() => closeResolve());
          })
      });
    });
  });
}
