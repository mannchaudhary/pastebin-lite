import { escapeHtml, page } from "@/lib/html";
import { isValidPasteId } from "@/lib/ids";
import { getStore } from "@/lib/store";
import { getNowMs } from "@/lib/time";

export const dynamic = "force-dynamic";

// Paste content is escaped and the CSP forbids all scripts, so user content can never execute.
const HTML_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

function notFound(): Response {
  const body = `<div class="card">
<h1>Paste unavailable</h1>
<p>This paste does not exist, has expired, or has reached its view limit.</p>
<p><a href="/">Create a new paste</a></p>
</div>`;
  return new Response(page("Paste unavailable", body), { status: 404, headers: HTML_HEADERS });
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isValidPasteId(id)) return notFound();

  let paste;
  try {
    // Viewing the HTML page counts as a view, same as the API, so limits can't be bypassed.
    paste = await getStore().view(id, getNowMs(req.headers));
  } catch (err) {
    console.error("Failed to read paste", err);
    const body = `<div class="card"><h1>Something went wrong</h1><p>Please try again.</p></div>`;
    return new Response(page("Error", body), { status: 500, headers: HTML_HEADERS });
  }
  if (!paste) return notFound();

  const meta: string[] = [`<span>ID: ${escapeHtml(id)}</span>`];
  meta.push(
    paste.remainingViews === null
      ? "<span>Views: unlimited</span>"
      : `<span>Remaining views: ${paste.remainingViews}</span>`,
  );
  meta.push(
    paste.expiresAtMs === null
      ? "<span>Never expires</span>"
      : `<span>Expires: ${new Date(paste.expiresAtMs).toISOString()}</span>`,
  );

  const body = `<div class="card">
<div class="meta">${meta.join("")}</div>
<pre>${escapeHtml(paste.content)}</pre>
</div>`;
  return new Response(page(`Paste ${id}`, body), { status: 200, headers: HTML_HEADERS });
}
