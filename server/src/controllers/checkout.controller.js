import { checkOutReservation } from "../services/checkout.service.js";
import { executeIdempotently, toPlain } from "../services/idempotency.service.js";
const checkOut = async (req, res, next) =>
{
    try {
        const result = await executeIdempotently({
            req,
            operation: "reservation.check-out",
            payload: { reservationId: req.params.id },
            execute: async () => {
                const reservation = await checkOutReservation(req.params.id, req.user.id);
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
        return res.status(result.statusCode).json(result.body);
        
    } catch (error) {
        next(error);
    }
}
export {checkOut}
