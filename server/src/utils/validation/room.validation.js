import Joi from "joi";

export const createRoomSchema = Joi.object({
    roomNumber: Joi.string()
        .trim()
        .max(20)
        .required(),

    roomType: Joi.string().trim().max(50),

    roomTypeRef: Joi.string().hex().length(24).allow(null),

    floor: Joi.number()
        .integer()
        .min(0)
        .required(),

    capacity: Joi.number().integer().min(1),

    pricePerNight: Joi.number().min(0),

    description: Joi.string()
        .trim()
        .max(500)
        .optional()
}).custom((value, helpers) => {
    if (!value.roomType && !value.roomTypeRef) return helpers.error("any.custom", { message: "Choose a room type." });
    if (!value.roomTypeRef && (value.capacity === undefined || value.pricePerNight === undefined)) return helpers.error("any.custom", { message: "Capacity and price are required when using a legacy room type." });
    return value;
}).messages({ "any.custom": "{{#message}}" });

export const updateRoomSchema = Joi.object({
    roomNumber: Joi.string().trim().max(20),
    roomType: Joi.string().trim().max(50),
    roomTypeRef: Joi.string().hex().length(24).allow(null),
    floor: Joi.number().integer().min(0),
    capacity: Joi.number().integer().min(1),
    pricePerNight: Joi.number().min(0),
    description: Joi.string().trim().max(500),
}).min(1);

export const updateRoomStatusSchema = Joi.object({
    status: Joi.string()
        .valid(
            "AVAILABLE",
            "OCCUPIED",
            "RESERVED",
            "DIRTY",
            "CLEANING",
            "OUT_OF_SERVICE"
        )
        .required()
});
export const assignHousekeeperSchema = Joi.object({

    housekeeperId: Joi.string()
    .hex()
        .length(24)
        .allow(null)
    .required()
})
