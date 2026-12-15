import mongoose from "mongoose";
import Facility from "../models/Facility.js";
import HotelService from "../models/HotelService.js";
import RestaurantProfile from "../models/RestaurantProfile.js";
import GalleryEntry from "../models/GalleryEntry.js";
import { deleteCloudinaryImage, imageMetadata, uploadCloudinaryImage } from "../media/cloudinaryImage.service.js";

const configs = {
  facilities: { Model: Facility, ownerType: "Facility", purpose: "FACILITY_IMAGE" },
  services: { Model: HotelService, ownerType: "HotelService", purpose: "SERVICE_IMAGE" },
  restaurant: { Model: RestaurantProfile, ownerType: "RestaurantProfile", purpose: "RESTAURANT_IMAGE", single: true },
  gallery: { Model: GalleryEntry, ownerType: "GalleryEntry", purpose: "GALLERY_IMAGE", titleField: true },
};
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const getConfig = (resource) => configs[resource] || (() => { throw fail("Public content type is invalid", 400); })();
const imageDetails = async (resource, records, { publicOnly = false } = {}) => {
  const config = getConfig(resource);
  const list = Array.isArray(records) ? records : [records];
  return list.map((item) => {
    const metadata = imageMetadata({ image: item.image, publicOnly });
    const image = metadata ? { ...metadata, variants: [{ purpose: "DISPLAY", url: metadata.url }, { purpose: "THUMBNAIL", url: metadata.url }] } : null;
    if (publicOnly) {
      return { _id: item._id, name: item.name || item.title, title: item.title, shortDescription: item.shortDescription, description: item.description, category: item.category, cuisine: item.cuisine, highlights: item.highlights, altText: item.altText, openingHours: item.openingHours, location: item.location, contact: item.contact, displayOrder: item.displayOrder, image };
    }
    return config.titleField ? { ...item, name: item.title, image } : { ...item, image };
  });
};

export const listContent = async (resource, { publicOnly = false } = {}) => {
  const config = getConfig(resource);
  const filter = publicOnly ? { isActive: true, isPublished: true } : {};
  return imageDetails(resource, await config.Model.find(filter).sort({ displayOrder: 1, [config.titleField ? "title" : "name"]: 1 }).lean(), { publicOnly });
};
export const createContent = async (resource, data, { actorId, file } = {}) => {
  const config = getConfig(resource);
  if (config.single && await config.Model.exists({})) throw fail("Only one restaurant profile can be managed", 409);
  if (config.titleField && !data.altText?.trim()) throw fail("Alternative text is required for gallery images", 400);
  const normalized = { ...data, description: data.description || null, category: data.category || null, shortDescription: data.shortDescription || null, cuisine: data.cuisine || null, openingHours: data.openingHours || null, location: data.location || null, contact: data.contact || null };
  if (config.titleField) { normalized.title = data.name; delete normalized.name; }
  if (typeof data.highlights === "string") normalized.highlights = data.highlights.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  const record = await config.Model.create(normalized);
  try {
    if (file) { const image = await uploadCloudinaryImage({ ...file, folder: `getheva/${resource}` }); record.image = image; await record.save(); }
    return (await imageDetails(resource, [record.toObject()]))[0];
  } catch (error) { await config.Model.deleteOne({ _id: record._id }); throw error; }
};
export const updateContent = async (resource, contentId, updates, { actorId, file } = {}) => {
  const config = getConfig(resource);
  if (!mongoose.isValidObjectId(contentId)) throw fail("Content identifier is invalid", 400);
  const record = await config.Model.findById(contentId);
  if (!record) throw fail("Content item not found", 404);
  for (const field of ["name", "shortDescription", "description", "category", "cuisine", "altText", "openingHours", "location", "contact", "isActive", "isPublished", "displayOrder"]) if (updates[field] !== undefined) record[config.titleField && field === "name" ? "title" : field] = updates[field] === "" ? null : updates[field];
  if (updates.highlights !== undefined) record.highlights = typeof updates.highlights === "string" ? updates.highlights.split(/\r?\n/).map((item) => item.trim()).filter(Boolean) : updates.highlights;
  await record.save();
  const previous = record.image;
  if (file) {
    const image = await uploadCloudinaryImage({ ...file, folder: `getheva/${resource}` });
    record.image = image; await record.save();
    if (previous?.publicId) await deleteCloudinaryImage(previous.publicId).catch(() => undefined);
  } else if (updates.removeImage === true && previous?.publicId) {
    record.image = null; await record.save(); await deleteCloudinaryImage(previous.publicId).catch(() => undefined);
  }
  return (await imageDetails(resource, [record.toObject()]))[0];
};
export const deleteContent = async (resource, contentId) => {
  const config = getConfig(resource);
  if (!config.titleField) throw fail("This content type cannot be deleted", 405);
  if (!mongoose.isValidObjectId(contentId)) throw fail("Content identifier is invalid", 400);
  const record = await config.Model.findById(contentId);
  if (!record) throw fail("Content item not found", 404);
  const reference = record.image;
  await config.Model.deleteOne({ _id: record._id });
  if (reference?.publicId) await deleteCloudinaryImage(reference.publicId).catch(() => undefined);
  return { id: record._id };
};
export const readContentImage = async (resource, contentId, assetId, variant = "DISPLAY", publicOnly = true) => {
  const config = getConfig(resource);
  if (!mongoose.isValidObjectId(contentId)) throw fail("Content image identifier is invalid", 400);
  const exists = await config.Model.exists({ _id: contentId, ...(publicOnly ? { isActive: true, isPublished: true } : {}) });
  if (!exists) throw fail("Content item not found", 404);
  const record = await config.Model.findById(contentId).select("image").lean();
  if (!record?.image?.url) throw fail("Content image not found", 404);
  return { redirectUrl: record.image.url };
};
