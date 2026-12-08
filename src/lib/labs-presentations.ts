import mongoose from "mongoose";

import PresentationModel from "@/models/Presentation";

/** Admin-made presentations carry no owner. */
const NO_OWNER = [{ ownerEmployeeId: { $in: ["", null] } }, { ownerEmployeeId: { $exists: false } }];

/**
 * Presentations an employee may see in the app: the admin's (no owner) plus
 * the ones this employee created. Other employees' presentations stay hidden.
 */
export function visibleToEmployee(employeeId: string) {
  return {
    isActive: { $ne: false },
    $or: [...NO_OWNER, { ownerEmployeeId: employeeId }],
  };
}

/**
 * A presentation the employee may change from the app: their own or the
 * admin's (the same one everywhere, so a change shows in the admin panel and
 * for everyone). Null for bad ids and other employees' presentations.
 */
export async function findOwnPresentation(id: string, employeeId: string) {
  if (!mongoose.isValidObjectId(id)) return null;
  return PresentationModel.findOne({ _id: id, ...visibleToEmployee(employeeId) });
}

type SlideLike = { _id?: unknown; imageUrl?: string | null; imageData?: string | null; order?: number | null };

export function slideSrc(slide: SlideLike) {
  return slide.imageUrl || (slide.imageData ? `data:image/jpeg;base64,${slide.imageData}` : "");
}

/**
 * Where the app loads a slide picture from. Pictures stored inside the
 * presentation (base64, uploaded from a computer) get their own URL
 * (`./[id]/image/[slideId]`) instead of being sent inline: the presentation
 * JSON stays small and each picture is downloaded once and cached.
 */
export function slideImageUrl(presentationId: string, slide: SlideLike) {
  if (slide.imageUrl && !slide.imageUrl.startsWith("data:")) return slide.imageUrl;
  // Lists and the player load slides without `imageData` (see LIST_PROJECTION),
  // so any slide without a plain URL is served by the image route.
  return slide._id ? `/api/labs/presentations/${presentationId}/image/${String(slide._id)}` : "";
}

/**
 * Projection for lists: everything but the slide pictures, which can be
 * megabytes each and are not needed to count slides or pick a cover.
 */
export const LIST_PROJECTION =
  "title description assigningType assignedTo assignedToId division date coverImage ownerEmployeeId slides._id slides.order slides.imageUrl";

export type PresentationLike = {
  _id: unknown;
  title?: string | null;
  description?: string | null;
  assigningType?: string | null;
  assignedTo?: string | null;
  assignedToId?: string | null;
  division?: string | null;
  date?: Date | null;
  coverImage?: string | null;
  slides?: SlideLike[] | null;
  ownerEmployeeId?: string | null;
};

/** Shape sent to the app; `slides` only when asked, since they can be heavy. */
export function presentationJson(p: PresentationLike, employeeId: string, withSlides = false) {
  const slides = [...(p.slides ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const id = String(p._id);
  // Never send a base64 cover inline: use the first slide's URL instead.
  const cover =
    p.coverImage && !p.coverImage.startsWith("data:")
      ? p.coverImage
      : slides[0]
        ? slideImageUrl(id, slides[0])
        : "";
  return {
    _id: String(p._id),
    title: p.title ?? "",
    description: p.description ?? "",
    assigningType: p.assigningType ?? "",
    assignedTo: p.assignedTo ?? "",
    assignedToId: p.assignedToId ?? "",
    division: p.division ?? "",
    date: p.date ?? null,
    coverImage: cover,
    slidesCount: slides.length,
    mine: Boolean(p.ownerEmployeeId) && p.ownerEmployeeId === employeeId,
    ...(withSlides ? { slides: slides.map((s) => ({ _id: String(s._id ?? ""), url: slideImageUrl(id, s) })) } : {}),
  };
}
