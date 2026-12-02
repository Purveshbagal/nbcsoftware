import { Readable } from "node:stream";
import { NextResponse } from "next/server";

import { readObject, storageKeyFromPath } from "@/lib/object-storage";

/**
 * Serves a Media Gallery / slide image from the MinIO bucket. Public by design,
 * like /api/files: keys contain a random UUID, and the admin pages and the
 * mobile app load these as plain image URLs without headers.
 */
export async function GET(request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key: segments } = await params;
  const key = storageKeyFromPath(segments);
  if (!key) return NextResponse.json({ error: "Not found" }, { status: 404 });

  let object;
  try {
    object = await readObject(key);
  } catch (error) {
    console.error("MinIO read failed:", error);
    return NextResponse.json({ error: "Storage unavailable" }, { status: 502 });
  }
  if (!object) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const etag = object.etag ? `"${object.etag}"` : undefined;
  if (etag && request.headers.get("if-none-match") === etag) {
    object.stream.destroy();
    return new NextResponse(null, { status: 304, headers: { ETag: etag } });
  }

  return new NextResponse(Readable.toWeb(object.stream) as ReadableStream, {
    headers: {
      "Content-Type": object.contentType,
      "Content-Length": String(object.size),
      // Keys are never reused, so the image at a URL never changes.
      "Cache-Control": "public, max-age=31536000, immutable",
      ...(etag ? { ETag: etag } : {}),
    },
  });
}
