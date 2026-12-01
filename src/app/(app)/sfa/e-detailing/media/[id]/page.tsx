import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { ArrowLeft } from "lucide-react";

import { PageHeader } from "@/components/sfa/page-header";
import { connectToDatabase } from "@/lib/mongodb";
import MediaAssetModel from "@/models/MediaAsset";
import { MediaImages, type MediaImage } from "./media-images";

export const dynamic = "force-dynamic";

export default async function MediaItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isValidObjectId(id)) notFound();

  await connectToDatabase();
  const item = await MediaAssetModel.findById(id).select("title images").lean<{
    title: string;
    images?: { _id: unknown; url: string; name?: string }[];
  }>();
  if (!item) notFound();

  const images: MediaImage[] = (item.images ?? []).map((image) => ({
    _id: String(image._id),
    url: image.url,
    name: image.name ?? "",
  }));

  return (
    <div className="flex flex-1 flex-col gap-6">
      <Link
        href="/sfa/e-detailing/media"
        className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-2 text-sm"
      >
        <ArrowLeft className="size-4" />
        Media Gallery
      </Link>
      <PageHeader
        title={item.title}
        description="Images uploaded here can be added as slides from any presentation."
      />
      <MediaImages mediaId={id} initialImages={images} />
    </div>
  );
}
