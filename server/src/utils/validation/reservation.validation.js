import joi from "joi";

const createReservationSchema = joi.object({
    
    customerId: joi.string()
        .hex()
        .length(24)
        .required(),
    roomId: joi.string()
        .hex()
        .length(24)
        .required(),
    checkInDate: joi.date()
        .iso()
        .required(),
    checkOutDate: joi.date()
        .iso()
        .required()
        .greater(joi.ref("checkInDate"))
    ,
    numberOfGuests: joi.number()
        .integer()
        .min(1)
        .required(),
    specialRequests: joi.string()
        .trim()
        .max(1000)
    .optional()
})

const updateReservationSchema = joi.object({
    customerId: joi.string().hex().length(24),
    roomId: joi.string().hex().length(24),
    checkInDate: joi.date().iso(),
    checkOutDate: joi.date().iso(),
    numberOfGuests: joi.number().integer().min(1),
    specialRequests: joi.string().trim().max(1000).allow(null, ""),
}).min(1)

const guestReservationSchema = joi.object({
    roomId: joi.string().hex().length(24).required(),
    checkInDate: joi.date().iso().required(),
    checkOutDate: joi.date().iso().required().greater(joi.ref("checkInDate")),
    numberOfGuests: joi.number().integer().min(1).required(),
    specialRequests: joi.string().trim().max(1000).optional(),
}).unknown(false);

const guestAvailabilitySchema = joi.object({
    roomTypeId: joi.string().hex().length(24).optional(),
    checkInDate: joi.date().iso().required(),
    checkOutDate: joi.date().iso().required().greater(joi.ref("checkInDate")),
    numberOfGuests: joi.number().integer().min(1).required(),
}).unknown(false);

export {
    createReservationSchema,
    updateReservationSchema,
    guestReservationSchema,
    guestAvailabilitySchema,
}
