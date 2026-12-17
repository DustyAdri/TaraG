// Small helpers shared by the API route handlers.

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const fail = (status: number, message: string): never => {
  throw new HttpError(status, message);
};

const MAX_BODY_BYTES = 8 * 1024;

/** Reads a small JSON object body. Requiring JSON also blocks plain cross-site form posts. */
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  if (!req.headers.get("content-type")?.includes("application/json")) fail(415, "Send JSON.");
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) fail(413, "That request is too large.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    fail(400, "That request couldn't be read.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) fail(400, "That request couldn't be read.");
  return body as Record<string, unknown>;
}

function toResponse(err: unknown): Response {
  if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status });
  console.error("API error:", err);
  return Response.json({ error: "Something went wrong on our side." }, { status: 500 });
}

export type ApiRequest = Request & { params: Record<string, string> };

/** Wraps a handler so thrown HttpErrors become JSON error responses. */
export const route =
  (handler: (req: ApiRequest) => Response | Promise<Response>) =>
  async (req: ApiRequest) => {
    try {
      return await handler(req);
    } catch (err) {
      return toResponse(err);
    }
  };

export const ok = (data: unknown = { ok: true }, init?: ResponseInit) => Response.json(data, init);

/** Validates a route parameter like :id (Firestore ids are short letters/digits). */
export function idParam(value: string | undefined): string {
  if (!value || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) fail(404, "Not found.");
  return value!;
}
