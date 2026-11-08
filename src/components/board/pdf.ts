// Turns a PDF into one image per page, in the browser, so the pages can go on the board like any
// other image. pdf.js is loaded only when a PDF is opened.

export const PDF_TYPE = "application/pdf";
export const MAX_PDF_BYTES = 50 * 1024 * 1024;
export const MAX_PDF_PAGES = 50;

// Pages are drawn this many pixels wide, sharp enough to zoom in and read.
const PAGE_PIXEL_WIDTH = 1600;

export function isPdf(file: File) {
  return file.type === PDF_TYPE || file.name.toLowerCase().endsWith(".pdf");
}

export type PdfPage = { file: File; width: number; height: number };

/**
 * Draws each page of `file` (up to MAX_PDF_PAGES) to an image file. `width` and `height` are the
 * page's size in PDF points. `total` is the document's page count, which may be more than returned.
 */
export async function renderPdfPages(file: File): Promise<{ pages: PdfPage[]; total: number }> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc ||= new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    const base = file.name.replace(/\.pdf$/i, "");
    const count = Math.min(doc.numPages, MAX_PDF_PAGES);
    const pages: PdfPage[] = [];
    for (let n = 1; n <= count; n++) {
      const page = await doc.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(4, PAGE_PIXEL_WIDTH / size.width) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport, background: "#ffffff" }).promise;
      const blob = await canvasToBlob(canvas);
      const ext = blob.type === "image/webp" ? "webp" : blob.type === "image/jpeg" ? "jpg" : "png";
      pages.push({
        file: new File([blob], `${base}-page-${n}.${ext}`, { type: blob.type }),
        width: size.width,
        height: size.height,
      });
      page.cleanup();
      canvas.width = canvas.height = 0;
    }
    return { pages, total: doc.numPages };
  } finally {
    await task.destroy();
  }
}

/** WebP keeps text sharp and files small; browsers that can't make it get JPEG. */
async function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  const encode = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
  const webp = await encode("image/webp");
  if (webp?.type === "image/webp") return webp;
  const jpeg = await encode("image/jpeg");
  if (jpeg) return jpeg;
  throw new Error("This browser couldn't draw the PDF's pages.");
}
