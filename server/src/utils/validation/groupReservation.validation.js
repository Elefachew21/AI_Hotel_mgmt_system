import joi from "joi";

const member = joi.object({
  customerId: joi.string().hex().length(24).required(),
  roomId: joi.string().hex().length(24).required(),
  checkInDate: joi.date().iso().required(),
  checkOutDate: joi.date().iso().greater(joi.ref("checkInDate")).required(),
  numberOfGuests: joi.number().integer().min(1).required(),
  specialRequests: joi.string().trim().max(1000).optional(),
});

export const createGroupReservationSchema = joi.object({
  name: joi.string().trim().min(1).max(200).required(),
  organizerCustomer: joi.string().hex().length(24).required(),
  contact: joi.object({
    email: joi.string().trim().email().max(254).allow("", null).optional(),
    phone: joi.string().trim().max(50).allow("", null).optional(),
  }).default({}),
  billingMode: joi.string().valid("SEPARATE").default("SEPARATE"),
  members: joi.array().items(member).min(1).max(100).required(),
});

export const addGroupMemberSchema = joi.object({
  reservationId: joi.string().hex().length(24).required(),
});

export const updateReservationBillingModeSchema = joi.object({
  billingMode: joi.string().valid("INDIVIDUAL", "MASTER").required(),
});

export const groupParamsSchema = joi.object({
  id: joi.string().hex().length(24).required(),
});

export const reservationBillingParamsSchema = joi.object({
  reservationId: joi.string().hex().length(24).required(),
});

export const groupMemberParamsSchema = joi.object({
  id: joi.string().hex().length(24).required(),
  reservationId: joi.string().hex().length(24).required(),
});
