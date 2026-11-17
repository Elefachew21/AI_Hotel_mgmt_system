import {
  getActiveTableByToken
} from "../services/restaurantTable.service.js";

import {
  getAvailableMenuItems
} from "../services/menuItem.service.js";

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
    const menuItems = await getAvailableMenuItems();

    return res.status(200).json({
      success: true,
      data: {
        menuItems
      }
    });
  } catch (error) {
    next(error);
  }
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
            data: { order: toPlain(order) },
          },
        };
      },
    });

    return res.status(idempotentResult.statusCode).json(idempotentResult.body);
  } catch (error) {
    next(error);
  }
};
