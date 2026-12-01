import { notFound } from "next/navigation";

import { connectToDatabase } from "@/lib/mongodb";
import PresentationModel from "@/models/Presentation";
import { SlidePlayer } from "./slide-player";

interface Props {
  params: Promise<{ id: string }>;
}

/** "View" on a presentation card: plays the slides one by one. */
export default async function PresentationPlayPage({ params }: Props) {
  const { id } = await params;

  await connectToDatabase();
  const presentation = await PresentationModel.findById(id).lean<{
    title: string;
    slides?: { imageUrl?: string; imageData?: string; order?: number }[];
  } | null>();
  if (!presentation) notFound();

  const slides = [...(presentation.slides ?? [])]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((s) => s.imageUrl || (s.imageData ? `data:image/jpeg;base64,${s.imageData}` : ""))
    .filter(Boolean);

  return <SlidePlayer presentationId={id} title={presentation.title} slides={slides} />;
}
