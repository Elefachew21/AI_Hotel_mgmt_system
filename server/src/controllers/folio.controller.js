import {
  getFolioByReservation,closeFolio
} from "../services/folio.service.js";
import { executeIdempotently, toPlain } from "../services/idempotency.service.js";
import { emitFeatureEvent } from "../realtime/feature.events.js";
import { assertActivePermission } from "../services/permission.service.js";

export const getFolio = async (req, res, next) => {
  try {
    const result = await getFolioByReservation(
      { actor: req.user, reservationId: req.params.reservationId }
    );

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};
export const close = async (req, res, next) => {
  try {
    assertActivePermission(req.user, "folios:close");
    const result = await executeIdempotently({
      req,
      operation: "folio.close",
      payload: { folioId: req.params.id },
      execute: async (idempotency) => {
        const folio = await closeFolio({
          actor: req.user,
          folioId: req.params.id,
          idempotency,
        });
        return {
          statusCode: 200,
          resourceId: folio._id,
          body: {
            success: true,
            message: "Folio closed successfully",
            data: { folio: toPlain(folio) },
          },
        };
      },
    });

    if (!result.replay) {
      const folio = result.body.data.folio;
      emitFeatureEvent("folios", "closed", {
        eventId: `folio:${folio._id}:closed`,
        resourceId: folio._id,
        status: folio.status,
        occurredAt: new Date().toISOString(),
        actorId: req.user.id,
      });
    }
    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    next(error);
  }
};
