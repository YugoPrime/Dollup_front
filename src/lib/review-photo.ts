// Review photos are shrunk in the browser before upload: longest side 1600 px,
// JPEG. The backend takes at most 2 MB. fitWithin and dataUrlToBase64 are pure
// so review-photo.test.ts runs them in Node; resizeToJpeg needs a browser.

/** Max decoded bytes the backend accepts, with a little headroom. */
const MAX_UPLOAD_BYTES = 1_900_000;
/** First quality is the normal one; the lower ones only for a very busy photo. */
const QUALITIES = [0.85, 0.72, 0.6];

export class PhotoDecodeError extends Error {
  constructor() {
    super("Please choose a JPG or PNG photo.");
    this.name = "PhotoDecodeError";
  }
}

/** Scale (w, h) so the longest side is at most `max`. Never upscales. */
export function fitWithin(w: number, h: number, max: number): { w: number; h: number } {
  const longest = Math.max(w, h);
  if (longest <= max) return { w, h };
  const scale = max / longest;
  return { w: Math.round(w * scale), h: Math.round(h * scale) };
}

/** "data:image/jpeg;base64,AAAA" -> "AAAA". */
export function dataUrlToBase64(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  return dataUrl.startsWith("data:") && comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new PhotoDecodeError());
    img.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new PhotoDecodeError())),
      "image/jpeg",
      quality,
    );
  });
}

/**
 * Decode `file` and redraw it as a JPEG no larger than maxPx on its longest
 * side. Browsers apply the EXIF rotation when drawing an <img>, so phone
 * photos come out upright. Throws PhotoDecodeError when the browser can't
 * read the file (some HEIC photos outside Safari).
 */
export async function resizeToJpeg(file: File, maxPx = 1600): Promise<Blob> {
  const img = await loadImage(file);
  const { naturalWidth: nw, naturalHeight: nh } = img;
  if (!nw || !nh) throw new PhotoDecodeError();
  const { w, h } = fitWithin(nw, nh, maxPx);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new PhotoDecodeError();
    // A transparent PNG would turn black as a JPEG.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    let blob = await canvasToJpeg(canvas, QUALITIES[0]);
    for (const q of QUALITIES.slice(1)) {
      if (blob.size <= MAX_UPLOAD_BYTES) break;
      blob = await canvasToJpeg(canvas, q);
    }
    return blob;
  } finally {
    // iOS Safari caps total canvas memory per page and frees it late; a
    // zero-size canvas releases its pixels now (several photos in a row).
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** Base64 of the blob's bytes, without the data: prefix. */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(dataUrlToBase64(String(reader.result)));
    reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the photo."));
    reader.readAsDataURL(blob);
  });
}
