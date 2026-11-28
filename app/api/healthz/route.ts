import { json } from "@/lib/http";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const PING_TIMEOUT_MS = 2000;

export async function GET() {
  try {
    const store = getStore();
    const ok = await Promise.race([
      store.ping(),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), PING_TIMEOUT_MS)),
    ]);
    return json({ ok, storage: store.kind });
  } catch (err) {
    // Always 200 + JSON so the health endpoint itself is reachable; `ok` reports persistence.
    return json({ ok: false, error: err instanceof Error ? err.message : "storage error" });
  }
}
