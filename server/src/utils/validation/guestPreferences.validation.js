import Joi from "joi";

export const guestPreferencesSchema = Joi.object({
  language: Joi.string().valid("en", "am"),
  emailNotifications: Joi.boolean(),
}).min(1).unknown(false);
