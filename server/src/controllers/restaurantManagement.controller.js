import {
  createRestaurantTable,
  getRestaurantTables,
  updateRestaurantTable
  ,regenerateRestaurantTableToken
} from "../services/restaurantTable.service.js";

import {
  createMenuItem,
  getAllMenuItems,
  updateMenuItem,
  setMenuItemAvailability,
  readMenuItemImage,
  updateMenuItemRecipe,
} from "../services/menuItem.service.js";
import { chargeRestaurantOrderToFolio } from "../services/restaurantBilling.service.js";
import { executeIdempotently, toPlain } from "../services/idempotency.service.js";
import { emitFeatureEvent } from "../realtime/feature.events.js";
import { assertActivePermission } from "../services/permission.service.js";

export const createTable = async (
  req,
  res,
  next
) => {
  try {
    const table = await createRestaurantTable(
      req.body
    );

    return res.status(201).json({
      success: true,
      message: "Restaurant table created successfully",
      data: { table }
    });
  } catch (error) {
    next(error);
  }
};

export const getTables = async (
  req,
  res,
  next
) => {
  try {
    const tables = await getRestaurantTables();

    return res.status(200).json({
      success: true,
      data: { tables }
    });
  } catch (error) {
    next(error);
  }
};

export const updateTable = async (
  req,
  res,
  next
) => {
  try {
    const table = await updateRestaurantTable(
      req.params.id,
      req.body
    );

    return res.status(200).json({
      success: true,
      message: "Restaurant table updated successfully",
      data: { table }
    });
  } catch (error) {
    next(error);
  }
};

export const regenerateTableToken = async (req, res, next) => {
  try { return res.json({ success: true, message: "Table QR token regenerated", data: { table: await regenerateRestaurantTableToken(req.params.id) } }); } catch (error) { next(error); }
};

export const createMenu = async (
  req,
  res,
  next
) => {
  try {
    const menuItem = await createMenuItem(
      { ...req.body, actor: req.user, file: req.menuFile }
    );

    return res.status(201).json({
      success: true,
      message: "Menu item created successfully",
      data: { menuItem }
    });
  } catch (error) {
    next(error);
  }
};

export const getMenus = async (
  req,
  res,
  next
) => {
  try {
    const menuItems = await getAllMenuItems();

    return res.status(200).json({
      success: true,
      data: { menuItems }
    });
  } catch (error) {
    next(error);
  }
};

export const updateMenu = async (
  req,
  res,
  next
) => {
  try {
    const menuItem = await updateMenuItem(
      req.params.id,
      req.body,
      { actor: req.user, file: req.menuFile }
    );

    return res.status(200).json({
      success: true,
      message: "Menu item updated successfully",
      data: { menuItem }
    });
  } catch (error) {
    next(error);
  }
};

export const menuImage = async (req, res, next) => {
  try {
    const result = await readMenuItemImage({
      menuItemId: req.params.id,
      assetId: req.params.assetId,
      variant: req.params.variant || "ORIGINAL",
    });
    return res.type(result.variant.mimeType).send(result.buffer);
  } catch (error) { return next(error); }
};

export const updateAvailability = async (
  req,
  res,
  next
) => {
  try {
    const menuItem =
      await setMenuItemAvailability(
        req.params.id,
        req.body.isAvailable
      );

    return res.status(200).json({
      success: true,
      message: "Menu item availability updated",
      data: { menuItem }
    });
  } catch (error) {
    next(error);
  }
};

export const updateRecipe = async (req, res, next) => {
  try { return res.json({ success: true, data: { menuItem: await updateMenuItemRecipe(req.params.id, req.body.recipe) } }); } catch (error) { next(error); }
};

export const chargeOrderToFolio = async (req, res, next) => {
  try {
    assertActivePermission(req.user, "payments:create");
    const result = await executeIdempotently({
      req,
      operation: "restaurant.order.charge-to-folio",
      payload: {
        orderId: req.params.orderId,
        reservationId: req.body.reservationId,
      },
      execute: async (idempotency) => {
        const charged = await chargeRestaurantOrderToFolio({
          actor: req.user,
          orderId: req.params.orderId,
          reservationId: req.body.reservationId,
          requestId: req.id,
        });
        return {
          statusCode: 200,
          resourceId: charged.folioItem._id,
          body: {
            success: true,
            message: "Restaurant order charged to folio successfully",
            data: {
              order: toPlain(charged.order),
              folio: toPlain(charged.folio),
              folioItem: toPlain(charged.folioItem),
            },
          },
        };
      },
    });

    if (!result.replay) {
      emitFeatureEvent("restaurant", "order-charged", {
        eventId: `restaurant-order:${req.params.orderId}:charged`,
        resourceId: req.params.orderId,
        occurredAt: new Date().toISOString(),
        actorId: req.user.id,
      });
      emitFeatureEvent("folios", "charge-added", {
        eventId: `restaurant-order:${req.params.orderId}:folio-charge`,
        resourceId: result.resourceId,
        occurredAt: new Date().toISOString(),
        actorId: req.user.id,
      });
    }
    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    next(error);
  }
};
