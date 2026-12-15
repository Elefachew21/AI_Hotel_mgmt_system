import { recordPayment } from "../services/payment.service.js";
import { getFolioTotals } from "../services/folio.service.js";
import { assertActivePermission } from "../services/permission.service.js";
import { emitFeatureEvent } from "../realtime/feature.events.js";
import {
  executeIdempotently,
  toPlain,
} from "../services/idempotency.service.js";

export const createPayment = async (req, res, next) => {
  try {
    assertActivePermission(req.user, "payments:create");
    const result = await executeIdempotently({
      req,
      operation: "payment.create",
      payload: req.body,
      execute: async (idempotency) => {
        const payment = await recordPayment({
          ...req.body,
          actor: req.user,
          idempotency,
        });
        const totals = await getFolioTotals(payment.folio);
        return {
          statusCode: 201,
          resourceId: payment._id,
          body: {
            success: true,
            message: "Payment recorded successfully",
            data: { payment: toPlain(payment), totals },
          },
        };
      },
    });

    if (!result.replay) {
      emitFeatureEvent("folios", "payment-recorded", {
        eventId: `payment:${result.resourceId}:recorded`,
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
