import Joi from "joi";

const objectId = Joi.string().hex().length(24);
const quantity = Joi.string().pattern(/^\d+(\.\d{1,3})?$/).custom((value, helpers) => Number(value) > 0 ? value : helpers.error("number.positive"));
const nonNegativeQuantity = Joi.string().pattern(/^\d+(\.\d{1,3})?$/);
const measurementUnit = Joi.string().valid("UNIT", "BOX", "PACK", "KG", "G", "LITER", "ML", "PIECE", "DOZEN", "SLICE", "TEASPOON", "TABLESPOON", "CUP");
const nonNegativeDensity = Joi.string().pattern(/^\d+(\.\d{1,6})?$/).allow(null, "");

export const createItemSchema = Joi.object({
  name: Joi.string().trim().max(160).required(), sku: Joi.string().trim().uppercase().max(80).required(),
  category: Joi.string().trim().max(100).required(), description: Joi.string().trim().max(1000).allow("", null),
  unit: measurementUnit.required(),
  quantityOnHand: nonNegativeQuantity.default("0"), reorderLevel: nonNegativeQuantity.required(), densityGramsPerMl: nonNegativeDensity,
});
export const updateItemSchema = Joi.object({
  name: Joi.string().trim().max(160), category: Joi.string().trim().max(100), description: Joi.string().trim().max(1000).allow("", null),
  unit: measurementUnit, reorderLevel: nonNegativeQuantity, densityGramsPerMl: nonNegativeDensity,
  isActive: Joi.boolean(),
}).min(1);
export const supplierSchema = Joi.object({ name: Joi.string().trim().max(160).required(), contactPerson: Joi.string().trim().max(160).allow("", null), phone: Joi.string().trim().max(40).allow("", null), email: Joi.string().email().max(254).allow("", null), address: Joi.string().trim().max(500).allow("", null) });
export const supplierUpdateSchema = supplierSchema.fork(["name"], (schema) => schema.optional()).keys({ isActive: Joi.boolean() }).min(1);
export const receiptSchema = Joi.object({ quantity: quantity.required(), supplier: objectId.allow(null), reason: Joi.string().trim().max(500).allow("", null), reference: Joi.string().trim().max(160).allow("", null), operationReference: Joi.string().trim().max(200).allow("", null) });
export const issueSchema = Joi.object({ quantity: quantity.required(), department: Joi.string().trim().max(120).required(), reason: Joi.string().trim().max(500).required(), reference: Joi.string().trim().max(160).allow("", null), operationReference: Joi.string().trim().max(200).allow("", null) });
export const adjustmentSchema = Joi.object({ expectedQuantity: nonNegativeQuantity.required(), quantityAfter: nonNegativeQuantity.required(), reason: Joi.string().trim().max(500).required(), reference: Joi.string().trim().max(160).allow("", null), operationReference: Joi.string().trim().max(200).allow("", null) });
