import { recordPayment } from "../services/payment.service.js";
import { getFolioTotals } from "../services/folio.service.js";
import {
  executeIdempotently,
  toPlain,
} from "../services/idempotency.service.js";

export const createPayment = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: "payment.create",
      payload: req.body,
      execute: async (idempotency) => {
        const payment = await recordPayment({
          ...req.body,
          userId: req.user.id,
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

    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    next(error);
  }
};
