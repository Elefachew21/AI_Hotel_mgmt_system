import Joi from "joi";

const code = Joi.string().trim().uppercase().pattern(/^[A-Z][A-Z0-9_]*$/).max(50);
const objectId = Joi.string().hex().length(24);
const bedConfiguration = Joi.array().items(Joi.object({
  bedType: objectId.required(),
  quantity: Joi.number().integer().min(1).max(20).required(),
})).max(20);
const roomSize = Joi.object({
  value: Joi.number().min(0).required(),
  unit: Joi.string().valid("SQ_M", "SQ_FT").required(),
});

export const createBedTypeSchema = Joi.object({
  name: Joi.string().trim().min(2).max(80).required(),
  code: code.required(),
  description: Joi.string().trim().max(500).allow("").optional(),
});

export const updateBedTypeSchema = createBedTypeSchema.fork(["name", "code"], (schema) => schema.optional()).min(1);
export const createRoomTypeSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).required(),
  code: code.required(),
  description: Joi.string().trim().max(1000).allow("").optional(),
  maxOccupancy: Joi.number().integer().min(1).max(100).required(),
  bedConfiguration: bedConfiguration.default([]),
  roomSize: roomSize.optional(),
  amenities: Joi.array().items(Joi.string().trim().min(1).max(100)).max(50).default([]),
  basePrice: Joi.number().min(0).required(),
  currency: Joi.string().trim().uppercase().pattern(/^[A-Z]{3}$/).default("ETB"),
});
export const updateRoomTypeSchema = createRoomTypeSchema.fork(
  ["name", "code", "maxOccupancy", "bedConfiguration", "roomSize", "amenities", "basePrice", "currency"],
  (schema) => schema.optional(),
).min(1);
export const updateStatusSchema = Joi.object({ isActive: Joi.boolean().required() });
