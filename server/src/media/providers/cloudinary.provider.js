import { v2 as cloudinary } from "cloudinary";
import { getMediaConfig } from "../media.config.js";

const configured = () => {
  const config = getMediaConfig();
  cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET, secure: true });
  return config;
};
const call = (fn) => new Promise((resolve, reject) => fn((error, result) => error ? reject(error) : resolve(result)));
const identifier = ({ contentHash, purpose, folder }) => `${folder}/${contentHash}/${purpose.toLowerCase()}`;

export const cloudinaryProvider = {
  async upload({ buffer, contentHash, purpose, mimeType }) {
    const { cloudinaryFolder } = configured();
    const publicId = identifier({ contentHash, purpose, folder: cloudinaryFolder });
    try {
      const result = await call((callback) => cloudinary.uploader.upload_stream({ public_id: publicId, resource_type: "image", type: "authenticated", overwrite: false, invalidate: false, format: mimeType === "image/webp" ? "webp" : undefined }, callback).end(buffer));
      return { provider: "CLOUDINARY", providerAssetId: result.public_id || publicId, providerResourceType: result.resource_type || "image", storageKey: null, created: true, mimeType: result.format ? `image/${result.format}` : mimeType, fileSize: result.bytes, width: result.width, height: result.height };
    } catch (error) {
      if (error?.http_code === 400 && /already exists|exists/i.test(error.message || "")) return { provider: "CLOUDINARY", providerAssetId: publicId, providerResourceType: "image", storageKey: null, created: false };
      throw error;
    }
  },
  async read({ providerAssetId, providerResourceType = "image", mimeType = "image/webp" }) {
    configured();
    const format = mimeType.split("/")[1] || "webp";
    const url = cloudinary.utils.private_download_url(providerAssetId, format, { resource_type: providerResourceType, type: "authenticated", attachment: false, expires_at: Math.floor(Date.now() / 1000) + 300, secure: true });
    const response = await fetch(url);
    if (!response.ok) { const error = new Error("Cloudinary media file not found"); error.statusCode = response.status === 404 ? 404 : 502; throw error; }
    return Buffer.from(await response.arrayBuffer());
  },
  async getMetadata({ providerAssetId, providerResourceType = "image" }) {
    configured();
    const result = await call((callback) => cloudinary.api.resource(providerAssetId, { resource_type: providerResourceType, type: "authenticated" }, callback));
    return { providerAssetId: result.public_id, providerResourceType: result.resource_type, mimeType: result.format ? `image/${result.format}` : undefined, fileSize: result.bytes, width: result.width, height: result.height };
  },
  async delete({ providerAssetId, providerResourceType = "image" }) {
    configured();
    const result = await call((callback) => cloudinary.uploader.destroy(providerAssetId, { resource_type: providerResourceType, type: "authenticated", invalidate: false }, callback));
    if (!(["ok", "not found"].includes(result.result))) throw Object.assign(new Error("Cloudinary media deletion failed"), { statusCode: 502 });
  },
};
