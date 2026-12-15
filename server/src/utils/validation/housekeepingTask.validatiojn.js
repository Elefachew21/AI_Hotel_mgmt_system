import Joi from "joi";
export const housekeepingTaskParamsSchema = Joi.object({
  id: Joi.string()
    .hex()
    .length(24)
    .required()
});
export const housekeepingTaskAssignmentSchema = Joi.object({
  housekeeperId: Joi.string().hex().length(24).allow(null).required(),
});
export const housekeepingTaskQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(25),
  search: Joi.string().trim().max(100).default(""),
  status: Joi.string().valid("PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED").default(""),
  reason: Joi.string().valid("CHECKOUT").default(""),
  roomId: Joi.string().hex().length(24).allow(""),
  assignedStaff: Joi.string().hex().length(24).allow(""),
});
