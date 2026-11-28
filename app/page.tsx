"use client";

import { FormEvent, useState } from "react";

type Created = { id: string; url: string };
type FieldErrors = Partial<Record<"content" | "ttl_seconds" | "max_views", string>>;

function parseOptionalInt(raw: string): number | undefined | "invalid" {
  const t = raw.trim();
  if (t === "") return undefined;
  if (!/^\d+$/.test(t)) return "invalid";
  const n = Number(t);
  return n >= 1 ? n : "invalid";
}

export default function HomePage() {
  const [content, setContent] = useState("");
  const [ttl, setTtl] = useState("");
  const [maxViews, setMaxViews] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [created, setCreated] = useState<Created | null>(null);
  const [copied, setCopied] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCreated(null);
    setCopied(false);

    const errs: FieldErrors = {};
    if (content.length === 0) errs.content = "Paste content cannot be empty.";
    const ttlVal = parseOptionalInt(ttl);
    if (ttlVal === "invalid") errs.ttl_seconds = "Must be a whole number of at least 1.";
    const viewsVal = parseOptionalInt(maxViews);
    if (viewsVal === "invalid") errs.max_views = "Must be a whole number of at least 1.";
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/pastes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, ttl_seconds: ttlVal, max_views: viewsVal }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFieldErrors(data.details ?? {});
        setError(data.error ?? `Request failed (${res.status})`);
        return;
      }
      setCreated(data as Created);
      setContent("");
    } catch {
      setError("Network error: could not reach the server.");
    } finally {
      setSubmitting(false);
    }
  }

  async function copy() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="card">
      <h1>New paste</h1>
      <p className="sub">Paste some text, optionally set an expiry or view limit, and share the link.</p>
      <form onSubmit={onSubmit} noValidate>
        <label htmlFor="content">Content</label>
        <textarea
          id="content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Paste your text here…"
          spellCheck={false}
        />
        {fieldErrors.content && <div className="field-error">{fieldErrors.content}</div>}

        <div className="row">
          <div>
            <label htmlFor="ttl">Expire after (seconds)</label>
            <input
              id="ttl"
              inputMode="numeric"
              value={ttl}
              onChange={(e) => setTtl(e.target.value)}
              placeholder="e.g. 3600 (optional)"
            />
            {fieldErrors.ttl_seconds ? (
              <div className="field-error">{fieldErrors.ttl_seconds}</div>
            ) : (
              <div className="hint">Leave empty to never expire.</div>
            )}
          </div>
          <div>
            <label htmlFor="views">Max views</label>
            <input
              id="views"
              inputMode="numeric"
              value={maxViews}
              onChange={(e) => setMaxViews(e.target.value)}
              placeholder="e.g. 5 (optional)"
            />
            {fieldErrors.max_views ? (
              <div className="field-error">{fieldErrors.max_views}</div>
            ) : (
              <div className="hint">Leave empty for unlimited views.</div>
            )}
          </div>
        </div>

        <button type="submit" disabled={submitting}>
          {submitting ? "Creating…" : "Create paste"}
        </button>
      </form>

      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}

      {created && (
        <div className="alert ok" role="status">
          Paste created. Share this link:
          <div className="share">
            <input readOnly value={created.url} onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="secondary" onClick={copy}>
              {copied ? "Copied" : "Copy"}
            </button>
            <a className="btn" href={created.url} target="_blank" rel="noopener noreferrer">
              Open
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
