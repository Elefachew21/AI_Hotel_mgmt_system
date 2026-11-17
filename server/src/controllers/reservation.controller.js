import { createReservation } from "../services/reservation.service.js";
import {
    executeIdempotently,
    toPlain,
} from "../services/idempotency.service.js";

const create = async (req, res, next) => {
    try {
        const result = await executeIdempotently({
            req,
            operation: "reservation.create",
            payload: req.body,
            execute: async (idempotency) => {
                const reservation = await createReservation({
                    ...req.body,
                    idempotency,
                });
                return {
                    statusCode: 201,
                    resourceId: reservation._id,
                    body: {
                        success: true,
                        message: "Reservation Created Successfully ",
                        data: { reservation: toPlain(reservation) },
                    },
                };
            },
        });
        return res.status(result.statusCode).json(result.body);
    } catch (error) {
        next(error);  
    }
}
export {create}
