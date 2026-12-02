"use client";

import * as React from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { shrinkImage } from "@/lib/shrink-image";

export type MediaImage = { _id: string; url: string; name: string };

function toImages(item: { images?: { _id: string; url: string; name?: string }[] }): MediaImage[] {
  return (item.images ?? []).map((image) => ({ _id: image._id, url: image.url, name: image.name ?? "" }));
}

export function MediaImages({ mediaId, initialImages }: { mediaId: string; initialImages: MediaImage[] }) {
  const [images, setImages] = React.useState(initialImages);
  const [uploading, setUploading] = React.useState<{ done: number; total: number } | null>(null);
  const [deleting, setDeleting] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  async function upload(files: File[]) {
    if (files.length === 0) return;
    setUploading({ done: 0, total: files.length });
    let failed = 0;
    // One request per image keeps each request small and lets progress show.
    for (const [index, file] of files.entries()) {
      try {
        const body = new FormData();
        body.append("images", await shrinkImage(file));
        const response = await fetch(`/api/sfa/media/${mediaId}/images`, { method: "POST", body });
        const data = await response.json().catch(() => ({}));
        if (response.status === 413) throw new Error("Image is too large for the server");
        if (!response.ok) throw new Error(data.error || "Upload failed");
        setImages(toImages(data.item));
      } catch (error) {
        failed++;
        toast.error(`${file.name}: ${error instanceof Error ? error.message : "Upload failed"}`);
      }
      setUploading({ done: index + 1, total: files.length });
    }
    setUploading(null);
    const added = files.length - failed;
    if (added > 0) toast.success(`${added} image${added === 1 ? "" : "s"} uploaded.`);
  }

  async function remove(image: MediaImage) {
    if (!window.confirm("Remove this image from the gallery? Slides already added stay as they are.")) return;
    setDeleting(image._id);
    try {
      const response = await fetch(`/api/sfa/media/${mediaId}/images?imageId=${image._id}`, { method: "DELETE" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not remove the image");
      setImages(toImages(data.item));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove the image");
    } finally {
      setDeleting(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-muted-foreground text-sm">
          {images.length} image{images.length === 1 ? "" : "s"}
        </span>
        <Button onClick={() => inputRef.current?.click()} disabled={uploading !== null}>
          {uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />}
          {uploading ? `Uploading ${uploading.done}/${uploading.total}…` : "Upload images"}
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          hidden
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            void upload(files);
          }}
        />
      </div>

      {images.length === 0 ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading !== null}
          className="text-muted-foreground hover:border-primary hover:text-primary flex flex-col items-center gap-2 rounded-xl border-2 border-dashed p-12 text-sm transition-colors"
        >
          <ImagePlus className="size-8" />
          No images yet. Click to upload (JPEG, PNG or WebP, up to 10 MB each).
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {images.map((image) => (
            <figure key={image._id} className="group bg-card relative overflow-hidden rounded-xl border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.url} alt={image.name} className="aspect-[4/3] w-full bg-white object-contain" />
              <figcaption className="text-muted-foreground truncate px-3 py-2 text-xs">{image.name || "Image"}</figcaption>
              <Button
                variant="destructive"
                size="icon-sm"
                className="absolute top-2 right-2 bg-white/90 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                onClick={() => remove(image)}
                disabled={deleting === image._id}
                aria-label="Remove image"
              >
                {deleting === image._id ? <Loader2 className="animate-spin" /> : <Trash2 />}
              </Button>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
