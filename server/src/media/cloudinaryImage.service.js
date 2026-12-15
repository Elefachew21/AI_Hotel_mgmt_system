import { v2 as cloudinary } from "cloudinary";
import crypto from "node:crypto";
import { validateImageBuffer } from "./media.validation.js";

const configure = () => {
  for (const key of ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) if (!process.env[key]) throw Object.assign(new Error("Cloudinary image storage is not configured"), { statusCode: 500 });
  cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET, secure: true });
};
const call = (fn) => new Promise((resolve, reject) => fn((error, result) => error ? reject(error) : resolve(result)));
export const uploadCloudinaryImage = async ({ buffer, mimeType, folder = "getheva/media", publicId = null }) => {
  const validation = validateImageBuffer({ buffer, mimeType, size: buffer?.length }); configure();
  const id = publicId || `${folder}/${crypto.randomUUID()}`;
  const result = await call((callback) => cloudinary.uploader.upload_stream({ public_id: id, resource_type: "image", type: "upload", overwrite: false, invalidate: true }, callback).end(buffer));
  return { url: result.secure_url, publicId: result.public_id || id, format: result.format || validation.extension, width: result.width || null, height: result.height || null };
};
export const deleteCloudinaryImage = async (publicId) => {
  if (!publicId || typeof publicId !== "string") return;
  configure();
  const result = await call((callback) => cloudinary.uploader.destroy(publicId, { resource_type: "image", type: "upload", invalidate: true }, callback));
  if (!["ok", "not found"].includes(result.result)) throw Object.assign(new Error("Cloudinary image deletion failed"), { statusCode: 502 });
};
export const imageMetadata = ({ image } = {}) => image ? ({ url: image.url, publicId: image.publicId, format: image.format || null, width: image.width || null, height: image.height || null }) : null;
