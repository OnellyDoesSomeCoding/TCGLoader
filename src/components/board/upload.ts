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

/**
 * A picture as a file the upload route takes: as it is if it can be, else redrawn as a JPEG (for other
 * picture types, or one over MAX_IMAGE_BYTES). Null if it still doesn't fit.
 */
export async function uploadableArt(art: Blob, name: string): Promise<File | null> {
  const ext = UPLOAD_TYPES[art.type];
  if (ext && art.size <= MAX_IMAGE_BYTES) return new File([art], `${name}.${ext}`, { type: art.type });
  const bitmap = await createImageBitmap(art);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  bitmap.close();
  const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  return jpeg && jpeg.size <= MAX_IMAGE_BYTES ? new File([jpeg], `${name}.jpg`, { type: "image/jpeg" }) : null;
}
