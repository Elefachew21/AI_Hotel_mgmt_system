import Joi from "joi";

const fields = {
  name: Joi.string().trim().min(1).max(150),
  shortDescription: Joi.string().trim().max(400).allow(null, ""),
  description: Joi.string().trim().max(1000).allow(null, ""),
  altText: Joi.string().trim().min(1).max(180),
  category: Joi.string().trim().max(100).allow(null, ""),
  cuisine: Joi.string().trim().max(150).allow(null, ""),
  highlights: Joi.string().trim().max(1000).allow(null, ""),
  openingHours: Joi.string().trim().max(1000).allow(null, ""),
  location: Joi.string().trim().max(250).allow(null, ""),
  contact: Joi.string().trim().max(250).allow(null, ""),
  isActive: Joi.boolean(),
  isPublished: Joi.boolean(),
  displayOrder: Joi.number().integer().min(0).max(100000),
};

export const createContentSchema = Joi.object({ ...fields, name: fields.name.required() }).unknown(false);
export const updateContentSchema = Joi.object({ ...fields, removeImage: Joi.boolean() }).min(1).unknown(false);
export const contentParamsSchema = Joi.object({
  resource: Joi.string().valid('facilities', 'services', 'restaurant', 'gallery').required(),
  id: Joi.string().hex().length(24).required(),
});
