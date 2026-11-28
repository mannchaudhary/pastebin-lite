/** Escapes text for safe inclusion in HTML element content and attribute values. */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const STYLE = `
:root{color-scheme:light dark;--bg:#f7f7f8;--card:#fff;--fg:#1b1b1f;--muted:#6b6b76;--border:#e3e3e8;--accent:#4f46e5;--code:#f2f2f5}
@media (prefers-color-scheme:dark){:root{--bg:#0f0f12;--card:#17171c;--fg:#ececf1;--muted:#9a9aa6;--border:#2a2a33;--accent:#818cf8;--code:#1e1e25}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:880px;margin:0 auto;padding:32px 16px}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:20px}
a{color:var(--accent)}
.brand{font-weight:700;text-decoration:none;color:var(--fg)}
.card{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:20px}
.meta{display:flex;flex-wrap:wrap;gap:8px 20px;color:var(--muted);font-size:13px;margin-bottom:12px}
pre{margin:0;background:var(--code);border:1px solid var(--border);border-radius:8px;padding:16px;overflow:auto;white-space:pre-wrap;word-break:break-word;font:13px/1.55 ui-monospace,SFMono-Regular,Consolas,monospace}
h1{font-size:22px;margin:0 0 8px}
p{margin:0 0 8px}
`;

export function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<header><a class="brand" href="/">Pastebin-Lite</a><a href="/">+ New paste</a></header>
${body}
</main>
</body>
</html>`;
}
