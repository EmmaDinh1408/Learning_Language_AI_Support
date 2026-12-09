import type { Card } from "./deviceApi";

export type CloudCard = Card & { photoPath?: string };
export const photoBucket = "eve-card-photos";
const jpegPrefix = "data:image/jpeg;base64,";

export function ownedPhoto(path: string, owner: string) {
  return /^[0-9a-f-]{36}\/(?:[0-9a-f-]{36}\/)?[0-9a-f]{64}\.jpg$/.test(path)
    && path.startsWith(owner + "/") && path.slice(owner.length + 1).length === 68;
}

export async function uploadCardPhoto(
  card: CloudCard, owner: string, enabled: boolean,
  request: (path: string, method: string, body?: object | Uint8Array, headers?: Record<string, string>) => Promise<unknown>,
): Promise<CloudCard> {
  const { photo, photoPath, ...metadata } = card;
  if (photoPath && ownedPhoto(photoPath, owner)) return { ...metadata, photoPath };
  if (!photo?.startsWith(jpegPrefix)) return { ...metadata, photo: null };
  if (!enabled) return { ...metadata, photo };

  const bytes = Uint8Array.from(atob(photo.slice(jpegPrefix.length)), (char) => char.charCodeAt(0));
  if (bytes.length > 200_000 || bytes.length < 5 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255
      || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw new Error("Ảnh thẻ JPEG không hợp lệ.");
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
  const path = owner + "/" + digest + ".jpg";
  try {
    await request(`/storage/v1/object/${photoBucket}/${path}`, "POST", bytes,
      { "Content-Type": "image/jpeg", "cache-control": "max-age=0" });
  } catch (reason) {
    if (!(reason instanceof Error && "status" in reason && (reason.status === 400 || reason.status === 409))) throw reason;
    const existing = await request(`/storage/v1/object/${photoBucket}/${path}`, "GET");
    if (!(existing instanceof ArrayBuffer) || existing.byteLength !== bytes.length
        || new Uint8Array(existing).some((byte, index) => byte !== bytes[index])) throw reason;
  }
  return { ...metadata, photoPath: path };
}
