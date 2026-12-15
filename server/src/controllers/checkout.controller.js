import { checkOutReservation } from "../services/checkout.service.js";
import { executeIdempotently, toPlain } from "../services/idempotency.service.js";
import { emitFeatureEvent } from "../realtime/feature.events.js";
const checkOut = async (req, res, next) =>
{
    try {
        const result = await executeIdempotently({
            req,
            operation: "reservation.check-out",
            payload: { reservationId: req.params.id },
            execute: async () => {
                const reservation = await checkOutReservation({ actor: req.user, reservationId: req.params.id });
                return {
                    statusCode: 200,
                    resourceId: reservation._id,
                    body: {
                        success: true,
                        message: "Guest CheckedOut Successfully",
                        data: { reservation: toPlain(reservation) },
                    },
                };
            },
        });
        if (!result.replay) {
            const reservation = result.body.data.reservation;
            emitFeatureEvent("reservations", "checked-out", {
                eventId: `reservation:${reservation._id}:checked-out`,
                resourceId: reservation._id,
                status: reservation.status,
                roomId: reservation.room,
                occurredAt: new Date().toISOString(),
                actorId: req.user.id,
            });
        }
        return res.status(result.statusCode).json(result.body);
        
    } catch (error) {
        next(error);
    }
}
export {checkOut}
