export function desktopHandoffHtml(code: string): string {
  const href = `melodex://auth?code=${encodeURIComponent(code)}`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="refresh" content="0;url=${href}" />
    <title>Opening Melodex Studio</title>
    <style>
      body { font-family: ui-sans-serif, system-ui, sans-serif; background: #050505; color: #e7e5e4; display: grid; min-height: 100vh; place-items: center; }
      a { color: #c4a574; }
    </style>
  </head>
  <body>
    <main>
      <p>Opening Melodex Studio…</p>
      <p><a href="${href}">Click here if the app does not open</a></p>
    </main>
    <script>window.location.replace(${JSON.stringify(href)});</script>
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
