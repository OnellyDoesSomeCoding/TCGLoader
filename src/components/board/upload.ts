import { upload } from "@vercel/blob/client";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const IMAGE_ACCEPT = "image/png,image/jpeg,image/gif,image/webp,image/svg+xml";

/** An image file's size in pixels, or a stand-in if the browser can't read it. */
export async function imageSize(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { width: img.naturalWidth || 400, height: img.naturalHeight || 300 };
  } catch {
    return { width: 400, height: 300 };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Uploads an image to blob storage under `folder` and returns its URL. `payload` tells the upload
 * route what it's for: a board's id, or BACKPACK_UPLOAD. Throws if it fails.
 */
export async function uploadImageFile(file: File, folder: string, payload: string) {
  const blob = await upload(`${folder}/${file.name.replace(/[^\w.-]+/g, "_")}`, file, {
    access: "public",
    handleUploadUrl: "/api/upload",
    clientPayload: payload,
  });
  return blob.url;
}

// Picture types the upload route takes, besides SVG.
const UPLOAD_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };
// A card's picture at most this big is uploaded as it is, if it's a JPEG or WebP. Anything else is redrawn
// as a WebP, which is usually a fraction of the size of a PNG and so uploads (and loads) much sooner.
const SMALL_ART_BYTES = 1024 * 1024;

/**
 * A card's picture as a small file the upload route takes: as it is when it's already a small JPEG or
 * WebP, else redrawn as a WebP (a JPEG where the browser can't write WebP). Null if it still doesn't fit.
 */
export async function uploadableArt(art: Blob, name: string): Promise<File | null> {
  const ext = UPLOAD_TYPES[art.type];
  if ((art.type === "image/jpeg" || art.type === "image/webp") && art.size <= SMALL_ART_BYTES) {
    return new File([art], `${name}.${ext}`, { type: art.type });
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(art);
  } catch {
    return ext && art.size <= MAX_IMAGE_BYTES ? new File([art], `${name}.${ext}`, { type: art.type }) : null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  bitmap.close();
  const encode = (type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  let small = await encode("image/webp", 0.86);
  // Browsers that can't write WebP hand back a PNG instead.
  if (!small || small.type !== "image/webp") small = await encode("image/jpeg", 0.88);
  // Keep the original when redrawing didn't help (an already well-packed picture).
  if (ext && art.size <= MAX_IMAGE_BYTES && (!small || small.size >= art.size)) return new File([art], `${name}.${ext}`, { type: art.type });
  if (!small || small.size > MAX_IMAGE_BYTES) return null;
  return new File([small], `${name}.${small.type === "image/webp" ? "webp" : "jpg"}`, { type: small.type });
}
