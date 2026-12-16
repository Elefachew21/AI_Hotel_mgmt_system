import mongoose from "mongoose";
import BedType from "../models/BedType.js";
import RoomType from "../models/RoomType.js";
import Room from "../models/Room.js";
import MediaReference from "../models/MediaReference.js";
import { buildLegacyImageMetadata, persistImageForOwner, deleteMediaAsset } from "../media/media.service.js";
import { readMediaAsset } from "../media/delivery/media.delivery.service.js";
import { deleteCloudinaryImage } from "../media/cloudinaryImage.service.js";
import { calculateCharges, getPricingSettings } from "./pricing.service.js";

const error = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const id = (value, label) => { if (!mongoose.isValidObjectId(value)) throw error(`${label} is invalid`, 400); };

const validateBeds = async (configuration) => {
  const entries = configuration || [];
  const ids = entries.map((entry) => String(entry.bedType));
  if (new Set(ids).size !== ids.length) throw error("Each bed type may appear only once in a configuration", 400);
  if (!ids.length) return;
  if (ids.some((value) => !mongoose.isValidObjectId(value))) throw error("One or more bed types are invalid", 400);
  const active = await BedType.countDocuments({ _id: { $in: ids }, isActive: true });
  if (active !== ids.length) throw error("Select only existing and active bed types", 409);
};

const populate = (query) => query.populate("bedConfiguration.bedType", "name code description isActive");
const findRoomType = (roomTypeId) => { id(roomTypeId, "Room type"); return populate(RoomType.findById(roomTypeId)); };
const addImageDetails = async (roomTypes) => {
  const list = Array.isArray(roomTypes) ? roomTypes : [roomTypes];
  const ids = list.map((roomType) => roomType?._id).filter(Boolean);
  const references = await MediaReference.find({ ownerType: "RoomType", purpose: "ROOM_TYPE_IMAGE", ownerId: { $in: ids } })
    .populate("mediaAsset", "_id processingStatus variants mimeType")
    .sort({ createdAt: -1 })
    .lean();
  const images = new Map();
  for (const reference of references) {
    if (reference.mediaAsset?.processingStatus !== "STORED" || images.has(String(reference.ownerId))) continue;
    images.set(String(reference.ownerId), {
      assetId: reference.mediaAsset._id,
      variants: ["ORIGINAL", "DISPLAY", "THUMBNAIL"].map((purpose) => ({
        purpose,
        url: `/api/public/room-types/${reference.ownerId}/images/${reference.mediaAsset._id}/${purpose}`,
      })),
    });
  }
  return list.map((roomType) => ({
    ...roomType,
    // Keep images written by the pre-shared-media implementation visible until
    // they are replaced through the current upload flow.
    image: images.get(String(roomType._id)) ? { ...(roomType.image?.url ? roomType.image : {}), ...images.get(String(roomType._id)) } : (roomType.image?.url ? roomType.image : null),
  }));
};

export const listRoomTypes = async ({ includeInactive = false } = {}) => addImageDetails(await populate(RoomType.find(includeInactive === "true" ? {} : { isActive: true }).sort({ name: 1 }).lean()));
export const listPublicRoomTypes = async () => {
  const pricingSettings = await getPricingSettings();
  const roomTypes = await RoomType.find({ isActive: true })
    .select("name description maxOccupancy basePrice currency bedConfiguration roomSize amenities image")
    .populate("bedConfiguration.bedType", "name code")
    .sort({ name: 1 })
    .lean();

  return (await addImageDetails(roomTypes)).map(({ _id, name, description, maxOccupancy, basePrice, currency, bedConfiguration, roomSize, amenities, image }) => ({
    _id,
    name,
    description,
    maxOccupancy,
    bedConfiguration: (bedConfiguration || []).map(({ bedType, quantity }) => ({
      name: bedType?.name || "",
      code: bedType?.code || "",
      quantity,
    })),
    roomSize: roomSize?.value == null ? null : { value: roomSize.value, unit: roomSize.unit },
    amenities: Array.isArray(amenities) ? amenities.filter((amenity) => typeof amenity === "string" && amenity.trim()) : [],
    image, startingPricing: calculateCharges(basePrice, { ...pricingSettings, currency: currency || pricingSettings.currency }),
  }));
};

export const addRoomTypeImage = async ({ roomTypeId, actorId, file }) => {
  id(roomTypeId, "Room type");
  const roomType = await RoomType.findById(roomTypeId).select("_id image");
  if (!roomType) throw error("Room type not found", 404);
  const previousLegacyImage = roomType.image;
  const previousReferences = await MediaReference.find({ ownerType: "RoomType", purpose: "ROOM_TYPE_IMAGE", ownerId: roomType._id })
    .populate("mediaAsset", "_id")
    .lean();
  const previousAssetIds = new Set(previousReferences.map((reference) => String(reference.mediaAsset?._id || reference.mediaAsset)).filter(Boolean));

  let persisted;
  try {
    persisted = await persistImageForOwner({ ...file, createdBy: actorId, ownerType: "RoomType", ownerId: roomType._id, purpose: "ROOM_TYPE_IMAGE" });
    roomType.image = buildLegacyImageMetadata({ asset: persisted.asset, url: `/api/public/room-types/${roomType._id}/images/${persisted.asset._id}/DISPLAY` });
    await roomType.save();
  } catch (failure) {
    const newAssetId = persisted?.asset?._id;
    if (newAssetId && !previousAssetIds.has(String(newAssetId))) {
      await MediaReference.deleteMany({ ownerType: "RoomType", purpose: "ROOM_TYPE_IMAGE", ownerId: roomType._id, mediaAsset: newAssetId }).catch(() => undefined);
      await deleteMediaAsset(newAssetId).catch(() => undefined);
    }
    const wrapped = error("Room type image upload failed. The existing image was preserved.", 502);
    wrapped.cause = failure;
    throw wrapped;
  }

  const newAssetId = persisted?.asset?._id;
  for (const reference of previousReferences) {
    if (newAssetId && String(reference.mediaAsset?._id || reference.mediaAsset) === String(newAssetId)) continue;
    await MediaReference.deleteOne({ _id: reference._id });
    if (reference.mediaAsset?._id) await deleteMediaAsset(reference.mediaAsset._id).catch(() => undefined);
  }
  if (previousLegacyImage?.publicId) await deleteCloudinaryImage(previousLegacyImage.publicId).catch(() => undefined);
  return (await addImageDetails([roomType.toObject()]))[0];
};

export const removeRoomTypeImage = async ({ roomTypeId, assetId = null }) => {
  const roomType = await RoomType.findById(roomTypeId).select("_id image");
  if (!roomType) throw error("Room type not found", 404);
  const query = { ownerType: "RoomType", purpose: "ROOM_TYPE_IMAGE", ownerId: roomType._id, ...(assetId ? { mediaAsset: assetId } : {}) };
  const reference = await MediaReference.findOne(query).populate("mediaAsset", "_id");
  if (reference) {
    await MediaReference.deleteOne({ _id: reference._id });
    await deleteMediaAsset(reference.mediaAsset._id);
  } else if (roomType.image?.url) {
    if (roomType.image.publicId) await deleteCloudinaryImage(roomType.image.publicId).catch(() => undefined);
  } else {
    throw error("Room type image not found", 404);
  }
  roomType.image = null;
  await roomType.save();
  return (await addImageDetails([roomType.toObject()]))[0];
};

export const readRoomTypeImage = async ({ roomTypeId, assetId, variant = "ORIGINAL", publicOnly = false }) => {
  const roomType = await RoomType.findOne({ _id: roomTypeId, ...(publicOnly ? { isActive: true } : {}) }).select("_id").lean();
  if (!roomType) throw error("Room type image not found", 404);
  const reference = await MediaReference.findOne({ ownerType: "RoomType", ownerId: roomType._id, ...(assetId ? { mediaAsset: assetId } : {}) }).lean();
  if (!reference) throw error("Room type image not found", 404);
  return readMediaAsset(reference.mediaAsset, variant);
};
export const getRoomType = async (roomTypeId) => {
  const roomType = await findRoomType(roomTypeId);
  if (!roomType) throw error("Room type not found. Choose an existing room type.", 404);
  return (await addImageDetails([roomType.toObject()]))[0];
};
export const createRoomType = async (data, { actorId = null, file = null } = {}) => {
  await validateBeds(data.bedConfiguration);
  let roomType;
  let persisted;
  try {
    roomType = await RoomType.create(data);
    if (file) {
      if (!actorId) throw error("Authenticated actor is required for image upload", 401);
      persisted = await persistImageForOwner({ ...file, createdBy: actorId, ownerType: "RoomType", ownerId: roomType._id, purpose: "ROOM_TYPE_IMAGE" });
      roomType.image = buildLegacyImageMetadata({ asset: persisted.asset, url: `/api/public/room-types/${roomType._id}/images/${persisted.asset._id}/DISPLAY` });
      await roomType.save();
    }
    return file ? getRoomType(roomType._id) : roomType.populate("bedConfiguration.bedType", "name code description isActive");
  } catch (caught) {
    if (roomType?._id) await RoomType.deleteOne({ _id: roomType._id }).catch(() => undefined);
    if (persisted?.asset?._id) {
      await MediaReference.deleteMany({ ownerType: "RoomType", purpose: "ROOM_TYPE_IMAGE", ownerId: roomType._id, mediaAsset: persisted.asset._id }).catch(() => undefined);
      await deleteMediaAsset(persisted.asset._id).catch(() => undefined);
    }
    if (caught.code === 11000) throw error("A room type with this code already exists. Choose a different code.", 409);
    if (file) { const wrapped = error("Room type image upload failed. The room type was not created.", 502); wrapped.cause = caught; throw wrapped; }
    throw caught;
  }
};
export const updateRoomType = async (roomTypeId, data) => {
  id(roomTypeId, "Room type");
  await validateBeds(data.bedConfiguration);
  try {
    const roomType = await RoomType.findByIdAndUpdate(roomTypeId, data, { new: true, runValidators: true });
    if (!roomType) throw error("Room type not found. Choose an existing room type.", 404);
    return getRoomType(roomType._id);
  } catch (caught) {
    if (caught.code === 11000) throw error("A room type with this code already exists. Choose a different code.", 409);
    throw caught;
  }
};
export const updateRoomTypeStatus = async (roomTypeId, isActive) => {
  id(roomTypeId, "Room type");
  const roomType = await RoomType.findByIdAndUpdate(roomTypeId, { isActive }, { new: true, runValidators: true });
  if (!roomType) throw error("Room type not found. Choose an existing room type.", 404);
  return getRoomType(roomType._id);
};

export const listBedTypes = async ({ includeInactive = false } = {}) => BedType.find(includeInactive === "true" ? {} : { isActive: true }).sort({ name: 1 });
export const getBedType = async (bedTypeId) => {
  id(bedTypeId, "Bed type");
  const bedType = await BedType.findById(bedTypeId);
  if (!bedType) throw error("Bed type not found. Choose an existing bed type.", 404);
  return bedType;
};
export const createBedType = async (data) => {
  try { return await BedType.create(data); } catch (caught) {
    if (caught.code === 11000) throw error("A bed type with this code already exists. Choose a different code.", 409);
    throw caught;
  }
};
export const updateBedType = async (bedTypeId, data) => {
  id(bedTypeId, "Bed type");
  if (data.code && await RoomType.exists({ "bedConfiguration.bedType": bedTypeId })) {
    // Code changes are safe because RoomTypes reference the ObjectId, not the code.
  }
  try { const bedType = await BedType.findByIdAndUpdate(bedTypeId, data, { new: true, runValidators: true }); if (!bedType) throw error("Bed type not found. Choose an existing bed type.", 404); return bedType; } catch (caught) {
    if (caught.code === 11000) throw error("A bed type with this code already exists. Choose a different code.", 409);
    throw caught;
  }
};
export const updateBedTypeStatus = async (bedTypeId, isActive) => {
  id(bedTypeId, "Bed type");
  if (!isActive && await RoomType.exists({ "bedConfiguration.bedType": bedTypeId, isActive: true })) throw error("This bed type is used by an active room type. Update that configuration first.", 409);
  const bedType = await BedType.findByIdAndUpdate(bedTypeId, { isActive }, { new: true, runValidators: true });
  if (!bedType) throw error("Bed type not found. Choose an existing bed type.", 404);
  return bedType;
};

export const resolveActiveRoomType = async (roomTypeId, session = null) => {
  id(roomTypeId, "Room type");
  let query = RoomType.findOne({ _id: roomTypeId, isActive: true });
  if (session) query = query.session(session);
  const roomType = await query;
  if (!roomType) throw error("The selected room type is inactive or unavailable. Choose another room type.", 409);
  return roomType;
};
