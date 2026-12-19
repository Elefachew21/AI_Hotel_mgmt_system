export const MEDIA_TYPES = Object.freeze(["IMAGE"]);
export const MEDIA_PROVIDERS = Object.freeze(["LOCAL", "CLOUDINARY"]);
export const MEDIA_PROCESSING_STATUSES = Object.freeze(["PROCESSING", "STORED", "FAILED", "DELETING", "DELETED", "CLEANUP_REQUIRED"]);
export const MEDIA_VARIANT_PURPOSES = Object.freeze(["ORIGINAL", "DISPLAY", "THUMBNAIL"]);
export const MEDIA_OWNER_TYPES = Object.freeze(["MaintenanceRequest", "InventoryItem", "MenuItem", "Room", "RoomType", "Facility", "HotelService", "RestaurantProfile", "GalleryEntry", "User"]);
export const MEDIA_PURPOSES = Object.freeze(["MAINTENANCE_PHOTO", "PRODUCT_IMAGE", "MENU_ITEM_IMAGE", "ROOM_IMAGE", "ROOM_TYPE_IMAGE", "FACILITY_IMAGE", "SERVICE_IMAGE", "RESTAURANT_IMAGE", "GALLERY_IMAGE", "PROFILE_IMAGE"]);
export const MEDIA_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MEDIA_ALLOWED_MIME_TYPES = Object.freeze(["image/jpeg", "image/png", "image/gif", "image/webp"]);
