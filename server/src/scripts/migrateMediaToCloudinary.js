import "dotenv/config";
import mongoose from "mongoose";
import connectDatabase from "../config/database.js";
import MediaReference from "../models/MediaReference.js";
import { readMediaAsset } from "../media/delivery/media.delivery.service.js";
import { uploadCloudinaryImage } from "../media/cloudinaryImage.service.js";
import RoomType from "../models/RoomType.js";
import Facility from "../models/Facility.js";
import HotelService from "../models/HotelService.js";
import RestaurantProfile from "../models/RestaurantProfile.js";
import GalleryEntry from "../models/GalleryEntry.js";
import MenuItem from "../models/MenuItem.js";

const dryRun = !process.argv.includes("--apply");
const mappings = {
  RoomType: { Model: RoomType, folder: "getheva/room-types" }, Facility: { Model: Facility, folder: "getheva/facilities" }, HotelService: { Model: HotelService, folder: "getheva/services" }, RestaurantProfile: { Model: RestaurantProfile, folder: "getheva/restaurant" }, GalleryEntry: { Model: GalleryEntry, folder: "getheva/gallery" }, MenuItem: { Model: MenuItem, folder: "getheva/menu" },
};

export const migrateMediaToCloudinary = async ({ apply = false } = {}) => {
  const result = { dryRun: !apply, scanned: 0, migrated: 0, skipped: 0, failed: [] };
  for (const [ownerType, mapping] of Object.entries(mappings)) {
    const references = await MediaReference.find({ ownerType }).populate("mediaAsset");
    for (const reference of references) {
      result.scanned += 1;
      const record = await mapping.Model.findById(reference.ownerId).select("image");
      if (!record || record.image?.publicId) { result.skipped += 1; continue; }
      try {
        const read = await readMediaAsset(reference.mediaAsset._id, "ORIGINAL");
        if (!apply) { result.migrated += 1; continue; }
        const image = await uploadCloudinaryImage({ buffer: read.buffer, mimeType: read.variant.mimeType, folder: mapping.folder });
        record.image = image; await record.save(); result.migrated += 1;
      } catch (error) { result.failed.push({ ownerType, ownerId: String(reference.ownerId), reason: error.message }); }
    }
  }
  return result;
};

if (process.argv[1]?.endsWith("migrateMediaToCloudinary.js")) {
  try { await connectDatabase(); console.log(JSON.stringify(await migrateMediaToCloudinary({ apply: !dryRun }), null, 2)); } finally { await mongoose.disconnect(); }
}
