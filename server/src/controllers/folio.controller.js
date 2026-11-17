import {
  getFolioByReservation,closeFolio
} from "../services/folio.service.js";
import { executeIdempotently, toPlain } from "../services/idempotency.service.js";

export const getFolio = async (req, res, next) => {
  try {
    const result = await getFolioByReservation(
      req.params.reservationId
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
    const result = await executeIdempotently({
      req,
      operation: "folio.close",
      payload: { folioId: req.params.id },
      execute: async () => {
        const folio = await closeFolio(req.params.id, req.user.id);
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

    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    next(error);
  }
};
