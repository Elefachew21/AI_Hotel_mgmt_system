import { checkInReservation } from "../services/checkin.service.js";
import { executeIdempotently, toPlain } from "../services/idempotency.service.js";

 const checkIn = async (req, res, next) => {
    try {
        const result = await executeIdempotently({
            req,
            operation: "reservation.check-in",
            payload: { reservationId: req.params.id },
            execute: async () => {
                const reservation = await checkInReservation(req.params.id, req.user.id);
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

        return res.status(result.statusCode).json(result.body);
    } catch (error) {
        next(error);
    }
};
export{checkIn}
