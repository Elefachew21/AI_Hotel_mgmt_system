import Joi from "joi";

export const createRestaurantTableSchema = Joi.object({
  tableNumber: Joi.string()
    .trim()
    .min(1)
    .max(50)
    .required(),

  capacity: Joi.number()
    .integer()
    .min(1)
    .max(50)
    .required()
});

export const updateRestaurantTableSchema = Joi.object({
  tableNumber: Joi.string()
    .trim()
    .min(1)
    .max(50)
    .optional(),

  capacity: Joi.number()
    .integer()
    .min(1)
    .max(50)
    .optional(),

  status: Joi.string()
    .valid(
      "AVAILABLE",
      "OCCUPIED",
      "OUT_OF_SERVICE"
    )
    .optional(),

  isActive: Joi.boolean()
    .optional()
}).min(1);

export const tableParamsSchema = Joi.object({
  id: Joi.string()
    .hex()
    .length(24)
    .required()
});

export const tableTokenParamsSchema = Joi.object({
  token: Joi.string()
    .trim()
    .min(20)
    .max(200)
    .required()
});

export const createOrderSessionSchema = Joi.object({
  tableToken: Joi.string()
    .trim()
    .min(20)
    .max(200),
  reservationToken: Joi.string().trim().min(20).max(200),
}).xor("tableToken", "reservationToken");

export const restaurantTableReservationSchema = Joi.object({
  reservationDate: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  reservationTime: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required(),
  partySize: Joi.number().integer().min(1).max(50).required(),
  seatingPreference: Joi.string().trim().max(100).allow(""),
  guestName: Joi.string().trim().min(2).max(150).required(),
  guestEmail: Joi.string().email().max(160).required(),
  guestPhone: Joi.string().trim().min(5).max(40).required(),
  notes: Joi.string().trim().max(500).allow(""),
});

export const restaurantTableReservationParamsSchema = Joi.object({ token: Joi.string().trim().min(20).max(200).required() });
export const restaurantReservationIdParamsSchema = Joi.object({ id: Joi.string().hex().length(24).required() });
export const restaurantTableReservationUpdateSchema = Joi.object({ status: Joi.string().valid("CONFIRMED", "REJECTED", "CANCELLED").required(), rejectionReason: Joi.when("status", { is: "REJECTED", then: Joi.string().trim().min(3).max(500).required(), otherwise: Joi.string().trim().max(500).allow("") }) });

export const createMenuItemSchema = Joi.object({
  name: Joi.string()
    .trim()
    .min(1)
    .max(150)
    .required(),

  description: Joi.string()
    .trim()
    .max(500)
    .optional(),

  category: Joi.string()
    .trim()
    .min(1)
    .max(100)
    .required(),

  price: Joi.number()
    .min(0)
    .precision(2)
    .required(),

  imageUrl: Joi.string()
    .uri()
    .max(500)
    .optional()
});

export const updateMenuItemSchema = Joi.object({
  name: Joi.string()
    .trim()
    .min(1)
    .max(150)
    .optional(),

  description: Joi.string()
    .trim()
    .max(500)
    .allow(null)
    .optional(),

  category: Joi.string()
    .trim()
    .min(1)
    .max(100)
    .optional(),

  price: Joi.number()
    .min(0)
    .precision(2)
    .optional(),

  imageUrl: Joi.string()
    .uri()
    .max(500)
    .allow(null)
    .optional(),

  removeImage: Joi.boolean()
    .optional(),

  isAvailable: Joi.boolean()
    .optional(),

  isActive: Joi.boolean()
    .optional()
}).min(1);

export const recipeUpdateSchema = Joi.object({
  recipe: Joi.array().items(Joi.object({
    inventoryItem: Joi.string().hex().length(24).required(),
    quantity: Joi.number().greater(0).required(),
    unit: Joi.string().valid("UNIT", "BOX", "PACK", "KG", "G", "LITER", "ML", "PIECE", "DOZEN", "SLICE", "TEASPOON", "TABLESPOON", "CUP").required(),
    wasteFactor: Joi.number().min(0).max(1).default(0),
  })).max(100).required(),
});

export const menuItemParamsSchema = Joi.object({
  id: Joi.string()
    .hex()
    .length(24)
    .required()
});

export const menuAvailabilitySchema = Joi.object({
  isAvailable: Joi.boolean()
    .required()
});

export const createFoodOrderSchema = Joi.object({
  sessionToken: Joi.string()
    .trim()
    .min(20)
    .max(200)
    .required(),

  items: Joi.array()
    .items(
      Joi.object({
        menuItemId: Joi.string()
          .hex()
          .length(24)
          .required(),

        quantity: Joi.number()
          .integer()
          .min(1)
          .max(50)
          .required(),

        notes: Joi.string()
          .trim()
          .max(300)
          .optional()
      })
    )
    .min(1)
    .max(50)
    .required(),

  customerNotes: Joi.string()
    .trim()
    .max(500)
    .optional()
});

export const restaurantOrderParamsSchema = Joi.object({
  orderId: Joi.string().hex().length(24).required(),
});

export const chargeRestaurantOrderSchema = Joi.object({
  reservationId: Joi.string().hex().length(24).required(),
});
