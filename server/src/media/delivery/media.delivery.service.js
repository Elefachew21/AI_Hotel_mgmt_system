import MediaAsset from "../../models/MediaAsset.js";
import { localProvider } from "../providers/local.provider.js";
import { cloudinaryProvider } from "../providers/cloudinary.provider.js";

export const readMediaAsset = async (mediaAssetId, variantPurpose = "ORIGINAL") => {
  const asset = await MediaAsset.findById(mediaAssetId);
  if (!asset || asset.processingStatus !== "STORED") { const error = new Error("Media asset not found"); error.statusCode = 404; throw error; }
  const variant = variantPurpose === "ORIGINAL" ? { storageKey: asset.storageKey, providerAssetId: asset.providerAssetId, providerResourceType: asset.providerResourceType, mimeType: asset.mimeType } : (asset.variants || []).find((entry) => entry.purpose === variantPurpose);
  if (!variant) { const error = new Error("Media variant not found"); error.statusCode = 404; throw error; }
  const provider = asset.provider === "CLOUDINARY" ? cloudinaryProvider : localProvider;
  return { asset, variant, buffer: await provider.read({ storageKey: variant.storageKey, providerAssetId: variant.providerAssetId || variant.storageKey, providerResourceType: variant.providerResourceType || "image", mimeType: variant.mimeType }) };
};
