import { Redis } from "@upstash/redis";

/**
 * Persistence layer.
 *
 * Production: Upstash Redis (REST API). Each paste is a Redis hash. Viewing a paste runs a single
 * Lua script atomically on the Redis server that checks expiry and the view limit and increments
 * the view counter in one step, so concurrent requests can never over-serve a paste or drive
 * remaining views negative.
 *
 * Local development only: if no Redis credentials are configured (and we are not running on
 * Vercel), an in-process store is used so the app can be tried without any external service.
 */

export type NewPaste = {
  id: string;
  content: string;
  createdAtMs: number;
  expiresAtMs: number | null;
  maxViews: number | null;
};

export type ViewedPaste = {
  content: string;
  remainingViews: number | null;
  expiresAtMs: number | null;
};

export interface PasteStore {
  readonly kind: string;
  create(paste: NewPaste): Promise<void>;
  /** Atomically records a view and returns the paste, or null if missing/expired/exhausted. */
  view(id: string, nowMs: number): Promise<ViewedPaste | null>;
  ping(): Promise<boolean>;
}

const KEY_PREFIX = "paste:";
// Redis-side key expiry is only a cleanup safety net; availability is decided by the Lua script
// using the (possibly test-overridden) "now". Keep keys around well past their logical expiry.
const CLEANUP_GRACE_SECONDS = 24 * 60 * 60;

const VIEW_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local data = redis.call('HMGET', key, 'content', 'expires_at', 'max_views', 'views')
if not data[1] then
  return nil
end
local expiresAt = tonumber(data[2])
if expiresAt ~= nil and now >= expiresAt then
  return nil
end
local maxViews = tonumber(data[3])
local views = tonumber(data[4]) or 0
if maxViews ~= nil and views >= maxViews then
  return nil
end
views = redis.call('HINCRBY', key, 'views', 1)
return { data[1], data[2] or '', data[3] or '', tostring(views) }
`;

function toViewed(content: string, expiresAtRaw: string, maxViewsRaw: string, viewsRaw: string) {
  const maxViews = maxViewsRaw === "" ? null : Number(maxViewsRaw);
  const views = Number(viewsRaw);
  return {
    content,
    expiresAtMs: expiresAtRaw === "" ? null : Number(expiresAtRaw),
    remainingViews: maxViews === null ? null : Math.max(0, maxViews - views),
  } satisfies ViewedPaste;
}

class RedisPasteStore implements PasteStore {
  readonly kind = "upstash-redis";
  constructor(private readonly redis: Redis) {}

  async create(p: NewPaste): Promise<void> {
    const key = KEY_PREFIX + p.id;
    const fields: Record<string, string> = {
      content: p.content,
      created_at: String(p.createdAtMs),
      views: "0",
    };
    if (p.expiresAtMs !== null) fields.expires_at = String(p.expiresAtMs);
    if (p.maxViews !== null) fields.max_views = String(p.maxViews);

    const tx = this.redis.multi();
    tx.hset(key, fields);
    if (p.expiresAtMs !== null) {
      const ttl = Math.ceil((p.expiresAtMs - p.createdAtMs) / 1000) + CLEANUP_GRACE_SECONDS;
      tx.expire(key, ttl);
    }
    await tx.exec();
  }

  async view(id: string, nowMs: number): Promise<ViewedPaste | null> {
    const res = (await this.redis.eval(VIEW_SCRIPT, [KEY_PREFIX + id], [String(nowMs)])) as
      | unknown[]
      | null;
    if (!res) return null;
    return toViewed(String(res[0]), String(res[1] ?? ""), String(res[2] ?? ""), String(res[3]));
  }

  async ping(): Promise<boolean> {
    return (await this.redis.ping()) === "PONG";
  }
}

type MemRecord = {
  content: string;
  expiresAtMs: number | null;
  maxViews: number | null;
  views: number;
};

/** Local-development fallback. Never used on Vercel (see getStore). */
class MemoryPasteStore implements PasteStore {
  readonly kind = "memory (local development only)";
  constructor(private readonly map: Map<string, MemRecord>) {}

  async create(p: NewPaste): Promise<void> {
    this.map.set(p.id, {
      content: p.content,
      expiresAtMs: p.expiresAtMs,
      maxViews: p.maxViews,
      views: 0,
    });
  }

  async view(id: string, nowMs: number): Promise<ViewedPaste | null> {
    // Synchronous check-and-increment: atomic within a single Node.js process.
    const r = this.map.get(id);
    if (!r) return null;
    if (r.expiresAtMs !== null && nowMs >= r.expiresAtMs) return null;
    if (r.maxViews !== null && r.views >= r.maxViews) return null;
    r.views += 1;
    return {
      content: r.content,
      expiresAtMs: r.expiresAtMs,
      remainingViews: r.maxViews === null ? null : Math.max(0, r.maxViews - r.views),
    };
  }

  async ping(): Promise<boolean> {
    return true;
  }
}

function redisCredentials(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url, token } : null;
}

export class StoreNotConfiguredError extends Error {
  constructor() {
    super(
      "No persistence configured: set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN " +
        "(or KV_REST_API_URL / KV_REST_API_TOKEN).",
    );
  }
}

export function getStore(): PasteStore {
  const creds = redisCredentials();
  if (creds) {
    // The REST client holds no connection state, so creating one per request is cheap and safe.
    return new RedisPasteStore(
      new Redis({ url: creds.url, token: creds.token, automaticDeserialization: false }),
    );
  }
  if (process.env.VERCEL) {
    // On serverless, in-memory state would silently break across instances: refuse instead.
    throw new StoreNotConfiguredError();
  }
  const g = globalThis as typeof globalThis & { __pasteDevStore?: Map<string, MemRecord> };
  g.__pasteDevStore ??= new Map();
  return new MemoryPasteStore(g.__pasteDevStore);
}
