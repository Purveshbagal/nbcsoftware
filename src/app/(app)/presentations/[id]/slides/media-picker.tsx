"use client";

import * as React from "react";
import Link from "next/link";
import { Loader2, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type GalleryImage = { _id: string; url: string; name: string };
export type GalleryAlbum = { _id: string; title: string; images: GalleryImage[] };

/**
 * "Add Slide" picker: every Media Gallery title with its images underneath.
 * Ticked images are added as slides in the order they were ticked.
 */
export function MediaPicker({
  open,
  onOpenChange,
  gallery,
  adding,
  onAdd,
  onUploadFromComputer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gallery: GalleryAlbum[];
  adding: boolean;
  onAdd: (urls: string[]) => void;
  onUploadFromComputer: () => void;
}) {
  // Keys are `${albumId}:${imageId}` so the same picture in two titles stays distinct.
  const [selected, setSelected] = React.useState<string[]>([]);

  // Start each opening with nothing ticked.
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSelected([]);
  }

  const urlByKey = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const album of gallery) for (const image of album.images) map.set(`${album._id}:${image._id}`, image.url);
    return map;
  }, [gallery]);

  function toggle(key: string) {
    setSelected((current) => (current.includes(key) ? current.filter((k) => k !== key) : [...current, key]));
  }

  function toggleAlbum(album: GalleryAlbum) {
    const keys = album.images.map((image) => `${album._id}:${image._id}`);
    const allOn = keys.every((key) => selected.includes(key));
    setSelected((current) =>
      allOn ? current.filter((key) => !keys.includes(key)) : [...current, ...keys.filter((key) => !current.includes(key))]
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Add slides from Media Gallery</DialogTitle>
          <DialogDescription>Tick the images you want. They are added in the order you tick them.</DialogDescription>
        </DialogHeader>

        <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4">
          {gallery.length === 0 ? (
            <div className="text-muted-foreground rounded-xl border border-dashed p-10 text-center">
              No images in the Media Gallery yet.{" "}
              <Link href="/sfa/e-detailing/media" className="text-primary underline">
                Open Media Gallery
              </Link>{" "}
              to add a title and upload images.
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {gallery.map((album) => {
                const keys = album.images.map((image) => `${album._id}:${image._id}`);
                const allOn = keys.every((key) => selected.includes(key));
                return (
                  <section key={album._id} className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2 border-b pb-2">
                      <h3 className="text-base font-semibold">
                        {album.title}{" "}
                        <span className="text-muted-foreground text-sm font-normal">({album.images.length})</span>
                      </h3>
                      <Button variant="ghost" size="sm" onClick={() => toggleAlbum(album)}>
                        {allOn ? "Clear all" : "Select all"}
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                      {album.images.map((image) => {
                        const key = `${album._id}:${image._id}`;
                        const position = selected.indexOf(key);
                        const on = position !== -1;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => toggle(key)}
                            aria-pressed={on}
                            className={`relative overflow-hidden rounded-lg border-2 bg-white text-left transition-colors ${
                              on ? "border-primary ring-primary/30 ring-2" : "hover:border-primary/50 border-transparent"
                            }`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={image.url} alt={image.name} loading="lazy" className="aspect-[4/3] w-full object-contain" />
                            <span
                              className={`absolute top-2 left-2 flex size-6 items-center justify-center rounded-md border-2 text-xs font-semibold ${
                                on ? "border-primary bg-primary text-primary-foreground" : "border-gray-300 bg-white/90"
                              }`}
                            >
                              {on ? position + 1 : null}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
          <Button variant="outline" onClick={onUploadFromComputer} disabled={adding}>
            <Upload />
            Upload from computer
          </Button>
          <Button
            onClick={() => onAdd(selected.map((key) => urlByKey.get(key)!).filter(Boolean))}
            disabled={selected.length === 0 || adding}
          >
            {adding && <Loader2 className="animate-spin" />}
            {selected.length === 0
              ? "Add slides"
              : `Add ${selected.length} slide${selected.length === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
