import { NextResponse } from "next/server";

import { requireEmployee } from "@/lib/labs-auth";
import MediaAssetModel from "@/models/MediaAsset";

/** Media Gallery titles with their images — the same list the admin's "Add Slide" picker shows. */
export async function GET(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;

  const albums = await MediaAssetModel.find({ kind: "media", "images.0": { $exists: true } })
    .select("title images")
    .sort({ title: 1 })
    .lean<{ _id: unknown; title: string; images: { _id: unknown; url: string; name?: string }[] }[]>();

  return NextResponse.json({
    albums: albums.map((a) => ({
      _id: String(a._id),
      title: a.title,
      images: a.images.map((i) => ({ _id: String(i._id), url: i.url, name: i.name ?? "" })),
    })),
  });
}
