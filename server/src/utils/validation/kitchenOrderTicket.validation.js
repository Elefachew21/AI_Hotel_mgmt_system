import Joi from "joi";

export const createKotSchema = Joi.object({
  foodOrderId: Joi.string()
    .hex()
    .length(24)
    .required()
});

export const kotParamsSchema = Joi.object({
  id: Joi.string()
    .hex()
    .length(24)
    .required()
});

export const kotStatusQuerySchema = Joi.object({
  status: Joi.string()
    .valid(
      "PENDING",
      "PREPARING",
      "COOKING",
      "READY",
      "SERVED",
      "CANCELLED"
    )
    .optional()
});

export const cancelKotSchema = Joi.object({
  reason: Joi.string().trim().min(3).max(500).required(),
});

export const reassignKotSchema = Joi.object({
  chefId: Joi.string().hex().length(24).required(),
  reason: Joi.string().trim().min(3).max(500).required(),
});

export const acceptKotSchema = Joi.object({
  estimatedDurationMinutes: Joi.number().integer().min(1).max(1440).required(),
});

export const updateKotEstimateSchema = Joi.object({
  estimatedDurationMinutes: Joi.number().integer().min(1).max(1440).required(),
  reason: Joi.string().trim().min(3).max(500).required(),
});
