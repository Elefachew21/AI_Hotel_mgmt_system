import Joi from "joi";

export const notificationParamsSchema = Joi.object({
  id: Joi.string().hex().length(24).required(),
});
