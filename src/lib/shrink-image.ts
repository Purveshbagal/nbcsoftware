/**
 * Browser-side: shrinks an image so its upload fits under the live server's
 * request-size limit (nginx answers 413 for larger bodies). Images already
 * small enough are sent untouched. Larger ones are scaled to at most
 * `maxSide` pixels on the long edge and re-encoded as JPEG, lowering quality
 * step by step until the file fits.
 */
export const UPLOAD_TARGET_BYTES = 900 * 1024;

export async function shrinkImage(file: File, maxBytes = UPLOAD_TARGET_BYTES, maxSide = 2000): Promise<File> {
  if (file.size <= maxBytes) return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file; // not decodable here; let the server reject it with a clear message
  }

  let scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    return file;
  }

  const encode = (quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

  let blob: Blob | null = null;
  // Try a few quality levels at each size, then shrink the size further.
  for (let round = 0; round < 4 && !(blob && blob.size <= maxBytes); round++) {
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    context.fillStyle = "#ffffff"; // JPEG has no transparency; keep PNG backgrounds white
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.88, 0.8, 0.7, 0.6]) {
      blob = await encode(quality);
      if (blob && blob.size <= maxBytes) break;
    }
    scale *= 0.75;
  }
  bitmap.close();

  if (!blob) return file;
  const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
}
