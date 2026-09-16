import {
  DESKTOP_AUTH_LOOPBACK_PORTS,
  desktopAuthLoopbackHref,
} from "./desktop-loopback";

export function desktopHandoffHtml(code: string): string {
  const nativeHref = `melodex://auth?code=${encodeURIComponent(code)}`;
  const loopbacks = DESKTOP_AUTH_LOOPBACK_PORTS.map((port) => desktopAuthLoopbackHref(code, port));
  const loopbackJson = JSON.stringify(loopbacks);
  const firstLoopback = loopbacks[0] ?? nativeHref;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Opening Melodex Studio</title>
    <style>
      body { font-family: ui-sans-serif, system-ui, sans-serif; background: #050505; color: #e7e5e4; display: grid; min-height: 100vh; place-items: center; }
      a { color: #c4a574; }
      p { max-width: 28rem; text-align: center; }
    </style>
  </head>
  <body>
    <main>
      <p>Opening Melodex Studio…</p>
      <p><a href="${nativeHref}">Open Melodex Studio</a></p>
      <p><a href="${firstLoopback}">Click here if the app does not open</a></p>
    </main>
    <script>
      const nativeHref = ${JSON.stringify(nativeHref)};
      const loopbacks = ${loopbackJson};
      window.location.replace(nativeHref);
      setTimeout(function () {
        loopbacks.forEach(function (href) {
          fetch(href, { mode: "cors", cache: "no-store" }).catch(function () {});
        });
      }, 400);
      setTimeout(function () {
        if (loopbacks[0]) window.location.replace(loopbacks[0]);
      }, 1600);
    </script>
  </body>
</html>`;
}

export function desktopHandoffErrorHtml(message: string, actionHref?: string, actionLabel?: string): string {
  const safe = message.replace(/[<>&]/g, (ch) => {
    if (ch === "<") return "&lt;";
    if (ch === ">") return "&gt;";
    return "&amp;";
  });
  const action =
    actionHref && actionLabel
      ? `<p><a href="${actionHref.replace(/"/g, "&quot;")}">${actionLabel.replace(/[<>&]/g, (ch) => {
          if (ch === "<") return "&lt;";
          if (ch === ">") return "&gt;";
          return "&amp;";
        })}</a></p>`
      : "";
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Desktop sign-in failed</title>
    <style>
      body { font-family: ui-sans-serif, system-ui, sans-serif; background: #050505; color: #e7e5e4; display: grid; min-height: 100vh; place-items: center; }
      main { max-width: 36rem; padding: 2rem; }
      a { color: #c4a574; }
    </style>
  </head>
  <body>
    <main>
      <h1>Could not finish desktop sign-in</h1>
      <p>${safe}</p>
      ${action}
      <p>You can keep using the website. Close this tab and try Sign in from Melodex Studio again after the issue is fixed.</p>
      <p><a href="/app">Continue on the website</a></p>
    </main>
  </body>
</html>`;
}
