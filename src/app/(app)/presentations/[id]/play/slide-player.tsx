"use client";

import { ChevronLeft, ChevronRight, Edit, Maximize, Minimize, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

interface Props {
  presentationId: string;
  title: string;
  slides: string[];
}

export function SlidePlayer({ presentationId, title, slides }: Props) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const total = slides.length;

  const prev = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);
  const next = useCallback(() => setIndex((i) => Math.min(total - 1, i + 1)), [total]);
  const close = useCallback(() => router.push("/presentations"), [router]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stage.current?.requestFullscreen();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        prev();
      } else if (e.key === "Home") setIndex(0);
      else if (e.key === "End") setIndex(Math.max(0, total - 1));
      else if (e.key === "Escape" && !document.fullscreenElement) close();
      else if (e.key === "f" || e.key === "F") toggleFullscreen();
    };
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [next, prev, close, toggleFullscreen, total]);

  return (
    <div ref={stage} className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      {/* Top bar */}
      <div className="flex items-center justify-between gap-4 px-4 py-3">
        <h1 className="truncate text-base font-medium">{title}</h1>
        <div className="flex items-center gap-1">
          {total > 0 && (
            <span className="mr-2 text-sm text-white/70">
              {index + 1} / {total}
            </span>
          )}
          <Link
            href={`/presentations/${presentationId}/slides`}
            className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-white/80 hover:bg-white/10 hover:text-white"
          >
            <Edit className="h-4 w-4" />
            Edit
          </Link>
          <button
            onClick={toggleFullscreen}
            title={fullscreen ? "Exit full screen (F)" : "Full screen (F)"}
            className="rounded-md p-2 text-white/80 hover:bg-white/10 hover:text-white"
          >
            {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
          <button
            onClick={close}
            title="Close (Esc)"
            className="rounded-md p-2 text-white/80 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Slide */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-16 pb-4">
        {total === 0 ? (
          <div className="text-center text-white/70">
            <p className="mb-4">This presentation has no slides yet.</p>
            <Link
              href={`/presentations/${presentationId}/slides`}
              className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
            >
              Add slides
            </Link>
          </div>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={slides[index]}
              alt={`Slide ${index + 1}`}
              className="max-h-full max-w-full select-none object-contain"
              onClick={next}
              draggable={false}
            />
            <button
              onClick={prev}
              disabled={index === 0}
              aria-label="Previous slide"
              className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 hover:bg-white/20 disabled:opacity-20"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              onClick={next}
              disabled={index === total - 1}
              aria-label="Next slide"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 hover:bg-white/20 disabled:opacity-20"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}
      </div>

      {/* Thumbnails */}
      {total > 1 && (
        <div className="flex gap-2 overflow-x-auto px-4 pb-4">
          {slides.map((src, i) => (
            <button
              key={i}
              onClick={() => setIndex(i)}
              className={`h-14 w-24 flex-none overflow-hidden rounded border-2 ${
                i === index ? "border-teal-400" : "border-transparent opacity-60 hover:opacity-100"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`Slide ${i + 1}`} className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
