import { newPasteId } from "@/lib/ids";
import { json, jsonError, publicOrigin } from "@/lib/http";
import { getStore } from "@/lib/store";
import { getNowMs } from "@/lib/time";
import { validateCreatePaste } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Request body must be valid JSON");
  }

  const result = validateCreatePaste(body);
  if (!result.ok) {
    return jsonError(400, result.error, { details: result.details });
  }
  const { content, ttlSeconds, maxViews } = result.value;

  const nowMs = getNowMs(req.headers);
  const id = newPasteId();

  try {
    await getStore().create({
      id,
      content,
      createdAtMs: nowMs,
      expiresAtMs: ttlSeconds === null ? null : nowMs + ttlSeconds * 1000,
      maxViews,
    });
  } catch (err) {
    console.error("Failed to create paste", err);
    return jsonError(500, "Failed to store paste");
  }

  return json({ id, url: `${publicOrigin(req)}/p/${id}` }, 201);
}

export async function GET() {
  return jsonError(405, "Method not allowed. Use POST to create a paste.");
}
