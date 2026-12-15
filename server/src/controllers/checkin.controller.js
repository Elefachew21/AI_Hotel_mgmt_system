import { checkInReservation } from "../services/checkin.service.js";
import { executeIdempotently, toPlain } from "../services/idempotency.service.js";
import { emitFeatureEvent } from "../realtime/feature.events.js";

 const checkIn = async (req, res, next) => {
    try {
        const result = await executeIdempotently({
            req,
            operation: "reservation.check-in",
            payload: { reservationId: req.params.id },
            execute: async () => {
                const reservation = await checkInReservation({ actor: req.user, reservationId: req.params.id });
                return {
                    statusCode: 200,
                    resourceId: reservation._id,
                    body: {
                        success: true,
                        message: "Guest checked in successfully",
                        data: { reservation: toPlain(reservation) },
                    },
                };
            },
        });

        if (!result.replay) {
            const reservation = result.body.data.reservation;
            emitFeatureEvent("reservations", "checked-in", {
                eventId: `reservation:${reservation._id}:checked-in`,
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
};
export{checkIn}
