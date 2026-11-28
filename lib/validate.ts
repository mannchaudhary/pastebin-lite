export type CreatePasteInput = {
  content: string;
  ttlSeconds: number | null;
  maxViews: number | null;
};

export type ValidationResult =
  | { ok: true; value: CreatePasteInput }
  | { ok: false; error: string; details: Record<string, string> };

// Keep pastes reasonably sized (~1 MB of text).
export const MAX_CONTENT_LENGTH = 1_000_000;
// Upper bounds keep values sane and safely within integer range.
const MAX_TTL_SECONDS = 10 * 365 * 24 * 60 * 60;
const MAX_VIEWS = 1_000_000_000;

function optionalPositiveInt(
  value: unknown,
  field: string,
  max: number,
  details: Record<string, string>,
): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    details[field] = `${field} must be an integer >= 1`;
    return null;
  }
  if (value > max) {
    details[field] = `${field} must be <= ${max}`;
    return null;
  }
  return value;
}

export function validateCreatePaste(body: unknown): ValidationResult {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "Request body must be a JSON object", details: {} };
  }
  const b = body as Record<string, unknown>;
  const details: Record<string, string> = {};

  if (typeof b.content !== "string" || b.content.length === 0) {
    details.content = "content is required and must be a non-empty string";
  } else if (b.content.length > MAX_CONTENT_LENGTH) {
    details.content = `content must be at most ${MAX_CONTENT_LENGTH} characters`;
  }

  const ttlSeconds = optionalPositiveInt(b.ttl_seconds, "ttl_seconds", MAX_TTL_SECONDS, details);
  const maxViews = optionalPositiveInt(b.max_views, "max_views", MAX_VIEWS, details);

  if (Object.keys(details).length > 0) {
    return { ok: false, error: Object.values(details)[0], details };
  }
  return { ok: true, value: { content: b.content as string, ttlSeconds, maxViews } };
}
