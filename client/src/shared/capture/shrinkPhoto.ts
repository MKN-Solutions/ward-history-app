// Photo shrinking, plus a thumbnail helper.
// A photo made small enough to send: drawn once onto a canvas no larger than `maxSide` and saved as JPEG.
// The browser turns the picture upright from its EXIF (image-orientation: from-image, the default).
// Never canvas to canvas (iOS can show an earlier picture), so the thumbnail is drawn
// from its own decode of the image, not from the shrunk photo's canvas.

/** Longer side of an uploaded photo (README: "resized client-side to ~2000 px JPEG"). */
export const PHOTO_MAX_SIDE = 2000;
export const THUMB_MAX_SIDE = 160;

/** Width and height that fit inside maxSide, never made larger. Pure, for tests. */
export function fitSize(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function draw<T>(file: Blob, maxSide: number, out: (canvas: HTMLCanvasElement) => Promise<T>): Promise<T> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const { width, height } = fitSize(img.naturalWidth, img.naturalHeight, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No canvas');
    ctx.fillStyle = '#fff'; // a see-through PNG on white, not black
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    try {
      return await out(canvas);
    } finally {
      canvas.width = 0; // frees the memory at once (small phones)
      canvas.height = 0;
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The photo as a JPEG whose longer side is at most `maxSide` (never made larger) */
export function shrinkPhoto(file: Blob, maxSide = PHOTO_MAX_SIDE, quality = 0.85): Promise<Blob> {
  return draw(file, maxSide, async (canvas) => {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('The photo could not be saved');
    return blob;
  });
}

/** A small JPEG data URL for lists (kept with the queue item, so it shows offline and after upload). */
export function photoThumb(file: Blob, maxSide = THUMB_MAX_SIDE): Promise<string> {
  return draw(file, maxSide, async (canvas) => canvas.toDataURL('image/jpeg', 0.7));
}
