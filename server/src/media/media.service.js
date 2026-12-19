import mongoose from "mongoose";
import sharp from "sharp";
import MediaAsset from "../models/MediaAsset.js";
import MediaCleanup from "../models/MediaCleanup.js";
import MediaReference from "../models/MediaReference.js";
import { getMediaProvider, getProviderByName } from "./media.provider.registry.js";
import { localProvider } from "./providers/local.provider.js";
import { cloudinaryProvider } from "./providers/cloudinary.provider.js";
import { MEDIA_OWNER_TYPES, MEDIA_PURPOSES } from "./media.constants.js";
import { validateImageBuffer } from "./media.validation.js";

const MAX_IMAGE_PIXELS = 36_000_000;
const serviceError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const dbOptions = (session) => session ? { session } : {};
const querySession = (query, session) => session ? query.session(session) : query;

export const buildLegacyImageMetadata = ({ asset, url }) => {
  const original = asset?.variants?.find((variant) => variant.purpose === "ORIGINAL");
  const display = asset?.variants?.find((variant) => variant.purpose === "DISPLAY") || original;
  const mimeType = original?.mimeType || asset?.mimeType || display?.mimeType || "image/jpeg";
  return { url, publicId: original?.providerAssetId || asset?.providerAssetId || display?.providerAssetId || original?.storageKey || asset?.storageKey || null, format: mimeType.split("/")[1] || null, width: original?.width || display?.width || null, height: original?.height || display?.height || null };
};

const createDerivatives = async (buffer) => {
  let metadata;
  try { metadata = await sharp(buffer, { failOn: "error" }).metadata(); } catch (_error) { throw serviceError("Image content is malformed or unsupported", 400); }
  if (!metadata.width || !metadata.height || metadata.width * metadata.height > MAX_IMAGE_PIXELS) throw serviceError("Image dimensions are too large", 400);
  const render = async (purpose, width, quality) => {
    const result = await sharp(buffer, { failOn: "error" }).rotate().resize({ width, height: width, fit: "inside", withoutEnlargement: true }).webp({ quality }).toBuffer({ resolveWithObject: true });
    return { purpose, buffer: result.data, mimeType: "image/webp", fileSize: result.data.length, width: result.info.width, height: result.info.height };
  };
  try { return { original: { width: metadata.width, height: metadata.height }, derivatives: [await render("DISPLAY", 2048, 82), await render("THUMBNAIL", 320, 72)] }; }
  catch (_error) { throw serviceError("Image processing failed", 400); }
};

const cleanupRecord = async ({ provider, asset, objects, error }) => MediaCleanup.create({ provider, asset: asset || null, objects: objects.map(({ providerAssetId, providerResourceType, storageKey }) => ({ providerAssetId, providerResourceType, storageKey: storageKey || null })), status: "PENDING", lastError: error?.message?.slice(0, 500) || null });
const cleanupObjects = async ({ provider, providerName, objects, asset }) => {
  const failed = [];
  for (const object of objects) {
    try { await provider.delete(object); } catch (_error) { failed.push(object); }
  }
  if (failed.length) await cleanupRecord({ provider: providerName, asset, objects: failed, error: new Error("Provider cleanup failed") });
};

export const persistImageForOwner = async ({ buffer, mimeType, fileSize, createdBy, ownerType, ownerId, purpose, session = null, replaceExisting = false }) => {
  if (!MEDIA_OWNER_TYPES.includes(ownerType) || !MEDIA_PURPOSES.includes(purpose)) throw serviceError("Media ownership values are invalid", 400);
  if (!mongoose.isValidObjectId(ownerId) || !mongoose.isValidObjectId(createdBy)) throw serviceError("Media owner or creator is invalid", 400);
  const { contentHash, extension } = validateImageBuffer({ buffer, mimeType, size: fileSize });
  const processed = await createDerivatives(buffer);
  const { name: providerName, provider } = getMediaProvider();
  const originalKey = `${contentHash}.${extension}`;
  const createdObjects = [];
  let asset = await querySession(MediaAsset.findOne({ provider: providerName, contentHash, mediaType: "IMAGE" }), session);
  let createdAsset = false;
  try {
    if (!asset) {
      const uploaded = await provider.upload({ buffer, storageKey: originalKey, contentHash, purpose: "ORIGINAL", mimeType });
      if (uploaded.created) createdObjects.push(uploaded);
      try {
        const [created] = await MediaAsset.create([{ mediaType: "IMAGE", mimeType, fileSize: buffer.length, contentHash, provider: providerName, storageKey: uploaded.storageKey || null, providerAssetId: uploaded.providerAssetId, providerResourceType: uploaded.providerResourceType || "image", processingStatus: "PROCESSING", createdBy }], dbOptions(session));
        asset = created; createdAsset = true;
      } catch (dbError) {
        if (dbError?.code !== 11000) throw dbError;
        createdObjects.length = 0;
        asset = await querySession(MediaAsset.findOne({ provider: providerName, contentHash, mediaType: "IMAGE" }), session);
      }
    }
    if (!asset) throw serviceError("Media asset could not be created", 500);
    const variantMetadata = [{ purpose: "ORIGINAL", storageKey: asset.storageKey, providerAssetId: asset.providerAssetId, providerResourceType: asset.providerResourceType || "image", mimeType: asset.mimeType, fileSize: asset.fileSize, width: processed.original.width, height: processed.original.height }];
    for (const variant of processed.derivatives) {
      const storageKey = `${contentHash}.${variant.purpose.toLowerCase()}.webp`;
      const uploaded = await provider.upload({ buffer: variant.buffer, storageKey, contentHash, purpose: variant.purpose, mimeType: variant.mimeType });
      if (uploaded.created) createdObjects.push(uploaded);
      variantMetadata.push({ purpose: variant.purpose, storageKey: uploaded.storageKey || null, providerAssetId: uploaded.providerAssetId, providerResourceType: uploaded.providerResourceType || "image", mimeType: uploaded.mimeType || variant.mimeType, fileSize: uploaded.fileSize || variant.fileSize, width: uploaded.width || variant.width, height: uploaded.height || variant.height });
    }
    await MediaAsset.updateOne({ _id: asset._id }, { $set: { processingStatus: "STORED", variants: variantMetadata } }, dbOptions(session));
    let previousAssetIds = [];
    if (replaceExisting) {
      const previousReferences = await querySession(MediaReference.find({ ownerType, ownerId, purpose }).select("_id mediaAsset"), session);
      previousAssetIds = previousReferences.map((reference) => reference.mediaAsset).filter((previousId) => String(previousId) !== String(asset._id));
      if (previousReferences.length) await MediaReference.deleteMany({ _id: { $in: previousReferences.map((reference) => reference._id) } }, dbOptions(session));
    }
    await MediaReference.create([{ mediaAsset: asset._id, ownerType, ownerId, purpose }], dbOptions(session)).catch((error) => { if (error?.code !== 11000) throw error; });
    return { asset: await querySession(MediaAsset.findById(asset._id), session), previousAssetIds, physicalCreated: createdObjects.length > 0, physicalObjects: createdObjects };
  } catch (error) {
    await cleanupObjects({ provider, providerName, objects: createdObjects, asset: createdAsset ? asset?._id : null });
    if (createdAsset) await MediaAsset.deleteOne({ _id: asset?._id }, dbOptions(session)).catch(() => undefined);
    throw error;
  }
};

export const deleteMediaAsset = async (mediaAssetId, { session = null } = {}) => {
  const references = await querySession(MediaReference.countDocuments({ mediaAsset: mediaAssetId }), session);
  if (references > 0) throw serviceError("Media asset is still referenced", 409);
  const asset = await querySession(MediaAsset.findById(mediaAssetId), session);
  if (!asset) throw serviceError("Media asset not found", 404);
  const claimed = await MediaAsset.findOneAndUpdate({ _id: asset._id, processingStatus: "STORED" }, { $set: { processingStatus: "DELETING" } }, { new: true, ...dbOptions(session) });
  if (!claimed) throw serviceError("Media asset deletion is already in progress", 409);
  const provider = asset.provider === "CLOUDINARY" ? cloudinaryProvider : localProvider;
  const objects = [{ providerAssetId: asset.providerAssetId || asset.storageKey, providerResourceType: asset.providerResourceType || "image", storageKey: asset.storageKey }, ...(asset.variants || []).filter((variant) => variant.providerAssetId || variant.storageKey).map((variant) => ({ providerAssetId: variant.providerAssetId || variant.storageKey, providerResourceType: variant.providerResourceType || "image", storageKey: variant.storageKey }))];
  try {
    for (const object of objects) await provider.delete(object);
    await MediaAsset.updateOne({ _id: asset._id, processingStatus: "DELETING" }, { $set: { processingStatus: "DELETED" } }, dbOptions(session));
  } catch (error) {
    await MediaAsset.updateOne({ _id: asset._id, processingStatus: "DELETING" }, { $set: { processingStatus: "CLEANUP_REQUIRED" } }, dbOptions(session));
    await cleanupRecord({ provider: asset.provider, asset: asset._id, objects, error });
    throw error;
  }
};

export const retryMediaCleanup = async (cleanupId) => {
  const cleanup = await MediaCleanup.findById(cleanupId);
  if (!cleanup) throw serviceError("Media cleanup record not found", 404);
  const provider = getProviderByName(cleanup.provider);
  const failed = [];
  for (const object of cleanup.objects) {
    try { await provider.delete(object); } catch (_error) { failed.push(object); }
  }
  cleanup.attempts += 1;
  cleanup.lastError = failed.length ? "Provider cleanup failed" : null;
  cleanup.status = failed.length ? "FAILED" : "COMPLETED";
  cleanup.nextAttemptAt = failed.length ? new Date(Date.now() + Math.min(cleanup.attempts * 60_000, 3_600_000)) : null;
  await cleanup.save();
  return cleanup;
};
