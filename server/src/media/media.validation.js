import crypto from "node:crypto";
import { MEDIA_ALLOWED_MIME_TYPES, MEDIA_MAX_IMAGE_BYTES } from "./media.constants.js";

const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

export const imageExtension = (mimeType) => ({ "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/jpeg": "jpg" }[mimeType]);

export const validateImageBuffer = ({ buffer, mimeType, size = buffer?.length }) => {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw fail("Image file is empty", 400);
  if (!MEDIA_ALLOWED_MIME_TYPES.includes(mimeType)) throw fail("Unsupported image type", 400);
  if (buffer.length > MEDIA_MAX_IMAGE_BYTES || size > MEDIA_MAX_IMAGE_BYTES) throw fail("Image file is too large", 400);
  const jpeg = buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  const png = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const gif = ["GIF87a", "GIF89a"].includes(buffer.subarray(0, 6).toString());
  const webp = buffer.subarray(0, 4).toString() === "RIFF" && buffer.subarray(8, 12).toString() === "WEBP";
  if (!(jpeg || png || gif || webp)) throw fail("Image content does not match a supported image format", 400);
  return { contentHash: crypto.createHash("sha256").update(buffer).digest("hex"), extension: imageExtension(mimeType) };
};

export const isSafeStorageKey = (storageKey) => typeof storageKey === "string" && /^[a-f0-9]{64}(\.(display|thumbnail))?\.(jpg|png|gif|webp)$/i.test(storageKey);
