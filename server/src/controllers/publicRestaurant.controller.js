import {
  getActiveTableByToken
} from "../services/restaurantTable.service.js";

import {
  getPublicMenuItems
} from "../services/menuItem.service.js";
import { readMenuItemImage } from "../services/menuItem.service.js";

import {
  createOrderSession
} from "../services/orderSession.service.js";

import {
  createFoodOrder
} from "../services/foodOrder.service.js";
import {
  executeIdempotently,
  toPlain,
} from "../services/idempotency.service.js";
import { getPublicOrder } from "../services/restaurantBill.service.js";
import { getPublicPricingSettings } from "../services/operationalSettings.service.js";

export const getPublicTable = async (req, res, next) => {
  try {
    const table = await getActiveTableByToken(req.params.token);

    return res.status(200).json({
      success: true,
      data: {
        table: {
          id: table._id,
          tableNumber: table.tableNumber,
          capacity: table.capacity
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

export const getPublicMenu = async (req, res, next) => {
  try {
    const [menuItems, pricing] = await Promise.all([getPublicMenuItems(), getPublicPricingSettings()]);

    return res.status(200).json({
      success: true,
      data: {
        menuItems, pricing
      }
    });
  } catch (error) {
    next(error);
  }
};

export const getPublicMenuImage = async (req, res, next) => {
  try {
    const result = await readMenuItemImage({
      menuItemId: req.params.id,
      assetId: req.params.assetId,
      variant: req.params.variant || "DISPLAY",
      publicOnly: true,
    });
    return res.type(result.variant.mimeType).send(result.buffer);
  } catch (error) { return next(error); }
};

export const startOrderSession = async (req, res, next) => {
  try {
    const idempotentResult = await executeIdempotently({
      req,
      operation: "restaurant.order-session.create",
      publicScope: req.body.tableToken,
      payload: req.body,
      execute: async (idempotency) => ({
        statusCode: 201,
        body: {
          success: true,
          message: "Order session created successfully",
          data: toPlain(await createOrderSession(req.body.tableToken, idempotency)),
        },
      }),
    });

    return res.status(idempotentResult.statusCode).json(idempotentResult.body);
  } catch (error) {
    next(error);
  }
};

export const submitFoodOrder = async (req, res, next) => {
  try {
    const idempotentResult = await executeIdempotently({
      req,
      operation: "restaurant.food-order.create",
      publicScope: req.body.sessionToken,
      payload: req.body,
      execute: async (idempotency) => {
        const order = await createFoodOrder({ ...req.body, idempotency });
        return {
          statusCode: 201,
          resourceId: order._id,
          body: {
            success: true,
            message: "Food order submitted successfully",
            data: { order: toPlain(order), trackingToken: order.trackingToken },
          },
        };
      },
    });

    return res.status(idempotentResult.statusCode).json(idempotentResult.body);
  } catch (error) {
    next(error);
  }
};

export const getPublicOrderStatus = async (req, res, next) => { try { return res.json({ success: true, data: { order: await getPublicOrder(req.params.token) } }); } catch (error) { next(error); } };
