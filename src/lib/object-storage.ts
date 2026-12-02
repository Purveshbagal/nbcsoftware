import { randomUUID } from "node:crypto";
import { Client } from "minio";

import { imageContentType, saveImage, UploadError } from "@/lib/uploads";

/**
 * Images for the Media Gallery and presentation slides live in a MinIO bucket.
 * The browser and the mobile app never talk to MinIO: they load
 * `/api/storage/<key>`, which this server streams from the bucket. That keeps
 * the bucket private and lets MinIO sit on an internal address.
 *
 * Configured with MINIO_ENDPOINT, MINIO_PORT, MINIO_USE_SSL, MINIO_ACCESS_KEY,
 * MINIO_SECRET_KEY and MINIO_BUCKET. Without them, uploads fall back to the
 * database (see `saveImage`), so local development works without MinIO.
 */

/** Top-level folders in the bucket that `/api/storage` will serve. */
export const STORAGE_FOLDERS = ["media", "slides"] as const;
export type StorageFolder = (typeof STORAGE_FOLDERS)[number];

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

type StorageConfig = { client: Client; bucket: string };

let cached: StorageConfig | null | undefined;
let bucketReady: Promise<void> | null = null;

function config(): StorageConfig | null {
  if (cached !== undefined) return cached;
  const endPoint = process.env.MINIO_ENDPOINT?.trim();
  const accessKey = process.env.MINIO_ACCESS_KEY?.trim();
  const secretKey = process.env.MINIO_SECRET_KEY?.trim();
  const bucket = process.env.MINIO_BUCKET?.trim();
  if (!endPoint || !accessKey || !secretKey || !bucket) {
    cached = null;
    return cached;
  }
  const port = Number(process.env.MINIO_PORT);
  cached = {
    bucket,
    client: new Client({
      endPoint,
      port: Number.isFinite(port) && port > 0 ? port : undefined,
      useSSL: process.env.MINIO_USE_SSL?.trim().toLowerCase() === "true",
      accessKey,
      secretKey,
    }),
  };
  return cached;
}

export function isObjectStorageConfigured() {
  return config() !== null;
}

/** Creates the bucket on first use if it does not exist yet. */
async function ensureBucket({ client, bucket }: StorageConfig) {
  bucketReady ??= (async () => {
    if (!(await client.bucketExists(bucket))) await client.makeBucket(bucket);
  })().catch((error) => {
    bucketReady = null; // retry on the next upload
    throw error;
  });
  return bucketReady;
}

/**
 * Validates an uploaded image and stores it: in MinIO when configured,
 * otherwise in the database. Returns the URL that serves it.
 */
export async function storeImage(file: File, maxBytes: number, folder: StorageFolder) {
  const storage = config();
  if (!storage) return saveImage(file, maxBytes, folder);

  const contentType = imageContentType(file);
  if (!contentType) {
    throw new UploadError("Invalid file type. Only JPEG, PNG, and WebP are allowed");
  }
  if (file.size > maxBytes) {
    throw new UploadError(`File size too large. Maximum ${maxBytes / (1024 * 1024)}MB allowed`);
  }

  const now = new Date();
  const key = `${folder}/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${randomUUID()}.${EXTENSIONS[contentType]}`;

  try {
    await ensureBucket(storage);
    const body = Buffer.from(await file.arrayBuffer());
    await storage.client.putObject(storage.bucket, key, body, body.length, { "Content-Type": contentType });
  } catch (error) {
    console.error("MinIO upload failed:", error);
    throw new Error("Could not save the image to storage. Please try again.");
  }
  return `/api/storage/${key}`;
}

/** Turns the path segments of `/api/storage/...` into a bucket key, or null if not allowed. */
export function storageKeyFromPath(segments: string[]) {
  if (segments.length < 2) return null;
  if (!(STORAGE_FOLDERS as readonly string[]).includes(segments[0])) return null;
  if (segments.some((s) => !s || s === "." || s === ".." || s.includes("\\"))) return null;
  return segments.join("/");
}

/** Reads one object for serving; null when storage is off or the key is missing. */
export async function readObject(key: string) {
  const storage = config();
  if (!storage) return null;
  try {
    const stat = await storage.client.statObject(storage.bucket, key);
    const stream = await storage.client.getObject(storage.bucket, key);
    const contentType =
      (stat.metaData?.["content-type"] as string | undefined) ||
      Object.entries(EXTENSIONS).find(([, ext]) => key.endsWith(`.${ext}`))?.[0] ||
      "application/octet-stream";
    return { stream, size: stat.size, contentType, etag: stat.etag };
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "NotFound" || code === "NoSuchKey") return null;
    throw error;
  }
}
