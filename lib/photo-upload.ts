// A photo from /admin to the photos storage (amplify/storage/resource.ts), served by the photos
// CDN: products/<slug>/… for products, promos/… for the app's offer pop-ups.
import { uploadData } from "aws-amplify/storage";
import outputs from "@/amplify_outputs.json";

export const photosUrl = (outputs as { custom?: { photosUrl?: string } }).custom?.photosUrl ?? "";

// Phone photos are large: sent at most `max` px wide/high as JPEG (on white, for labels with a
// transparent background).
async function shrink(file: File, max: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("encode"))), "image/jpeg", 0.86));
}

// Returns the photo's public URL.
export async function uploadPhoto(file: File, folder: string, max = 1600): Promise<string> {
  const blob = await shrink(file, max);
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  await uploadData({ path, data: blob, options: { contentType: "image/jpeg" } }).result;
  return `${photosUrl}/${path}`;
}
