import MenuItem from "../models/MenuItem.js";
import mongoose from "mongoose";
import MediaReference from "../models/MediaReference.js";
import { persistImageForOwner, deleteMediaAsset } from "../media/media.service.js";
import { readMediaAsset } from "../media/delivery/media.delivery.service.js";
import { deleteCloudinaryImage } from "../media/cloudinaryImage.service.js";
import InventoryItem from "../models/InventoryItem.js";
import { isConvertible } from "./measurement.service.js";

const error = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const imageFilter = { ownerType: "MenuItem", purpose: "MENU_ITEM_IMAGE" };

const addImageDetails = async (items) => {
  const list = Array.isArray(items) ? items : [items];
  const ids = list.map((item) => item?._id).filter(Boolean);
  const references = await MediaReference.find({ ...imageFilter, ownerId: { $in: ids } })
    .populate("mediaAsset", "_id processingStatus variants mimeType")
    .sort({ createdAt: -1 })
    .lean();
  const images = new Map();
  for (const reference of references) {
    if (reference.mediaAsset?.processingStatus !== "STORED" || images.has(String(reference.ownerId))) continue;
    images.set(String(reference.ownerId), {
      assetId: reference.mediaAsset._id,
      variants: ["ORIGINAL", "DISPLAY", "THUMBNAIL"].map((purpose) => ({ purpose, url: `/api/public/restaurant/menu-items/${reference.ownerId}/images/${reference.mediaAsset._id}/${purpose}` })),
    });
  }
  return list.map((item) => ({
    ...item,
    // Preserve legacy embedded image metadata for records created before the
    // shared media reference flow was introduced.
    image: images.get(String(item._id)) || (item.image?.url ? item.image : null),
  }));
};

export const getAvailableMenuItems = async () => {
  const items = await MenuItem.find({
    isActive: true,
    isAvailable: true
  })
    .sort({ category: 1, name: 1 })
    .lean();
  return addImageDetails(items);
};

const toPublicMenuItem = (item) => ({
  _id: item._id,
  name: item.name,
  description: item.description,
  category: item.category,
  price: item.price,
  image: item.image || null,
});

export const updateMenuItemRecipe = async (menuItemId, recipe) => {
  const menuItem = await MenuItem.findById(menuItemId);
  if (!menuItem) throw error("Menu item not found", 404);
  const ingredientIds = recipe.map((line) => String(line.inventoryItem));
  if (new Set(ingredientIds).size !== ingredientIds.length) throw error("Each inventory ingredient may appear only once in a recipe", 400);
  const ingredients = await InventoryItem.find({ _id: { $in: ingredientIds }, isActive: true }).select("_id unit densityGramsPerMl").lean();
  if (ingredients.length !== ingredientIds.length) throw error("Every recipe ingredient must reference an active inventory item", 400);
  const ingredientDetails = new Map(ingredients.map((ingredient) => [String(ingredient._id), ingredient]));
  for (const line of recipe) { const ingredient = ingredientDetails.get(String(line.inventoryItem)); if (!isConvertible(line.unit, ingredient.unit, Number(ingredient.densityGramsPerMl?.toString?.() || ingredient.densityGramsPerMl || 0))) throw error(`Recipe unit ${line.unit} cannot be reliably converted to inventory unit ${ingredient.unit}`, 400); }
  menuItem.recipe = recipe;
  menuItem.recipeVersion = (menuItem.recipeVersion || 1) + 1;
  await menuItem.save();
  return addImageDetails(menuItem.toObject()).then((items) => items[0]);
};

export const getPublicMenuItems = async () => (await getAvailableMenuItems()).map(toPublicMenuItem);

export const getMenuItemById = async (menuItemId) => {
  const menuItem = await MenuItem.findOne({
    _id: menuItemId,
    isActive: true,
    isAvailable: true
  }).lean();

  if (!menuItem) {
    const error = new Error("Menu item is unavailable");
    error.statusCode = 404;
    throw error;
  }

  return menuItem;
};

export const createMenuItem = async ({
  actor = null,
  name,
  description,
  category,
  price,
  imageUrl,
  file = null,
}) => {
  const menuItem = await MenuItem.create({
    name: name.trim(),
    description: description?.trim() || null,
    category: category.trim(),
    price,
    imageUrl: imageUrl?.trim() || null,
    isAvailable: true,
    isActive: true
  });

  try {
    if (file) {
      if (!actor?.id) throw error("Authenticated actor is required for image upload", 401);
      await persistImageForOwner({ ...file, createdBy: actor.id, ownerType: "MenuItem", ownerId: menuItem._id, purpose: "MENU_ITEM_IMAGE" });
    }
    return (await addImageDetails(menuItem.toObject()))[0];
  } catch (failure) {
    await MenuItem.deleteOne({ _id: menuItem._id });
    throw failure;
  }
};

export const getAllMenuItems = async () => {
  const items = await MenuItem.find()
    .sort({ category: 1, name: 1 })
    .lean();
  return addImageDetails(items);
};

export const updateMenuItem = async (
  menuItemId,
  updates,
  { actor = null, file = null } = {},
) => {
  const menuItem = await MenuItem.findById(menuItemId);

  if (!menuItem) {
    const error = new Error("Menu item not found");
    error.statusCode = 404;
    throw error;
  }

  const allowedFields = [
    "name",
    "description",
    "category",
    "price",
    "imageUrl",
    "isAvailable",
    "isActive"
  ];

  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      menuItem[field] =
        typeof updates[field] === "string"
          ? updates[field].trim()
          : updates[field];
    }
  }

  await menuItem.save();

  const previousLegacyImage = menuItem.image;
  const previousReference = await MediaReference.findOne({ ...imageFilter, ownerId: menuItem._id }).populate("mediaAsset", "_id");
  if (file) {
    if (!actor?.id) throw error("Authenticated actor is required for image upload", 401);
    await persistImageForOwner({ ...file, createdBy: actor.id, ownerType: "MenuItem", ownerId: menuItem._id, purpose: "MENU_ITEM_IMAGE" });
    if (previousReference) { await MediaReference.deleteOne({ _id: previousReference._id }); await deleteMediaAsset(previousReference.mediaAsset._id).catch(() => undefined); }
    menuItem.image = null;
    await menuItem.save();
    if (previousLegacyImage?.publicId) await deleteCloudinaryImage(previousLegacyImage.publicId).catch(() => undefined);
  } else if (updates.removeImage === true && previousReference) {
    await MediaReference.deleteOne({ _id: previousReference._id }); await deleteMediaAsset(previousReference.mediaAsset._id);
    menuItem.image = null;
    await menuItem.save();
  } else if (updates.removeImage === true && previousLegacyImage?.url) {
    if (previousLegacyImage.publicId) await deleteCloudinaryImage(previousLegacyImage.publicId).catch(() => undefined);
    menuItem.image = null;
    await menuItem.save();
  }

  return (await addImageDetails(menuItem.toObject()))[0];
};

export const setMenuItemAvailability = async (
  menuItemId,
  isAvailable
) => {
  const menuItem = await MenuItem.findByIdAndUpdate(
    menuItemId,
    {
      $set: {
        isAvailable
      }
    },
    {
      new: true,
      runValidators: true
    }
  );

  if (!menuItem) {
    const error = new Error("Menu item not found");
    error.statusCode = 404;
    throw error;
  }

  return menuItem;
};

export const readMenuItemImage = async ({ menuItemId, assetId, variant = "ORIGINAL", publicOnly = false }) => {
  const query = publicOnly ? { _id: menuItemId, isActive: true, isAvailable: true } : { _id: menuItemId };
  const menuItem = await MenuItem.findOne(query).select("_id");
  if (!menuItem) throw error("Menu item not found", 404);
  const reference = await MediaReference.findOne({ ownerType: "MenuItem", ownerId: menuItemId, mediaAsset: assetId }).lean();
  if (!reference) throw error("Menu item image not found", 404);
  return readMediaAsset(reference.mediaAsset, variant);
};
