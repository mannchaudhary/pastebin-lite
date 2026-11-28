import { json, jsonError } from "@/lib/http";
import { isValidPasteId } from "@/lib/ids";
import { getStore } from "@/lib/store";
import { getNowMs } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isValidPasteId(id)) {
    return jsonError(404, "Paste not found or no longer available");
  }

  let paste;
  try {
    paste = await getStore().view(id, getNowMs(req.headers));
  } catch (err) {
    console.error("Failed to read paste", err);
    return jsonError(500, "Failed to read paste");
  }

  if (!paste) {
    return jsonError(404, "Paste not found or no longer available");
  }

  return json({
    content: paste.content,
    remaining_views: paste.remainingViews,
    expires_at: paste.expiresAtMs === null ? null : new Date(paste.expiresAtMs).toISOString(),
  });
}
