import { createHash } from "node:crypto";
import { BlobNotFoundError, BlobPreconditionFailedError, get, head, put } from "@vercel/blob";
import { isDoc, mergeDocs } from "../shared/merge.js";
import type { Doc } from "../shared/types.js";

// There is no login. Each set of trips is filed under a long random key that
// only the linked devices hold; the key arrives in a header, never in the URL,
// and only its hash is used as the file name.
const KEY = /^[a-z2-9]{26}$/;
const MAX_BYTES = 500_000;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

function pathFor(request: Request): string | null {
  const key = request.headers.get("x-trips-key") ?? "";
  return KEY.test(key) ? `trips/${createHash("sha256").update(key).digest("hex")}.json` : null;
}

async function load(path: string): Promise<{ doc: Doc; etag?: string }> {
  // The ETag on a download can be a weakened one that `ifMatch` rejects, so take
  // it from the metadata. Reading it before the content is the safe order: if
  // another device saves in between, the write is refused and we merge again.
  let etag: string;
  try {
    etag = (await head(path)).etag;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return { doc: { v: 1, trips: [] } };
    throw error;
  }
  const file = await get(path, { access: "private", useCache: false });
  if (!file || file.statusCode !== 200) throw new Error("Stored trips could not be read");
  return { doc: (await new Response(file.stream).json()) as Doc, etag };
}

function failed(error: unknown) {
  console.error("sync failed", error);
  return json({ error: "Storage is unavailable" }, 503);
}

export async function GET(request: Request) {
  const path = pathFor(request);
  if (!path) return json({ error: "Invalid key" }, 400);
  try {
    return json((await load(path)).doc);
  } catch (error) {
    return failed(error);
  }
}

export async function POST(request: Request) {
  const path = pathFor(request);
  if (!path) return json({ error: "Invalid key" }, 400);

  const text = await request.text();
  if (text.length > MAX_BYTES) return json({ error: "Too much data" }, 413);
  let incoming: unknown;
  try {
    incoming = JSON.parse(text);
  } catch {
    return json({ error: "Invalid data" }, 400);
  }
  if (!isDoc(incoming)) return json({ error: "Invalid data" }, 400);

  try {
    for (let attempt = 0; ; attempt++) {
      const { doc, etag } = await load(path);
      const merged = mergeDocs(doc, incoming);
      const body = JSON.stringify(merged);
      if (body.length > MAX_BYTES * 2) return json({ error: "Too much data" }, 413);
      if (etag && body === JSON.stringify(doc)) return json(merged);
      try {
        await put(path, body, {
          access: "private",
          contentType: "application/json",
          addRandomSuffix: false,
          // Another device may have saved since we read: if so, merge again.
          ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
        });
        return json(merged);
      } catch (error) {
        const raced = error instanceof BlobPreconditionFailedError || !etag;
        if (!raced || attempt >= 3) throw error;
      }
    }
  } catch (error) {
    return failed(error);
  }
}
