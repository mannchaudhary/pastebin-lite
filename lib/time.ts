/**
 * Returns the "current time" in ms used for expiry logic.
 * When TEST_MODE=1, the `x-test-now-ms` header (ms since epoch) overrides the clock.
 */
export function getNowMs(headers: Headers): number {
  if (process.env.TEST_MODE === "1") {
    const raw = headers.get("x-test-now-ms");
    if (raw !== null && raw.trim() !== "") {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return Math.floor(parsed);
    }
  }
  return Date.now();
}
