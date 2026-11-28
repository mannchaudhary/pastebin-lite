import { jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

// Unknown API routes still answer with JSON rather than an HTML 404 page.
function notFound() {
  return jsonError(404, "Not found");
}

export const GET = notFound;
export const POST = notFound;
export const PUT = notFound;
export const PATCH = notFound;
export const DELETE = notFound;
