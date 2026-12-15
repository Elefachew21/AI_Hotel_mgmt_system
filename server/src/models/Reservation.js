import mongoose from "mongoose";

const reservationSchema = new mongoose.Schema(
    {
        reservationNumber: {
            type: String,
            trim: true,
            unique: true,
            sparse: true,
            index: true,
        },
        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Customer",
            required: true,
            index: true
        },

        room: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Room",
            required: true,
            index: true
        },

        groupReservation: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "GroupReservation",
            default: null,
            index: true,
        },
        billingMode: {
            type: String,
            enum: ["INDIVIDUAL", "MASTER"],
            default: "INDIVIDUAL",
            index: true,
        },
        billingVersion: {
            type: Number,
            default: 0,
            min: 0,
        },

        checkInDate: {
            type: Date,
            required: true
        },

        checkOutDate: {
            type: Date,
            required: true
        },

        // Actual check-in event



        checkedInAt: {
    type: Date,
    default: null
            },

checkedInBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null
},

checkedOutAt: {
    type: Date,
    default: null
},

checkedOutBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null
},
        numberOfGuests: {
            type: Number,
            required: true,
            min: 1
        },

        pricePerNight: {
            type: Number,
            required: true,
            min: 0
        },

        totalAmount: {
            type: Number,
            required: true,
            min: 0
        },
        baseAmount: { type: Number, min: 0, default: null },
        taxAmount: { type: Number, min: 0, default: 0 },
        serviceChargeAmount: { type: Number, min: 0, default: 0 },
        pricingTaxRate: { type: Number, min: 0, max: 100, default: 0 },
        pricingServiceChargeRate: { type: Number, min: 0, max: 100, default: 0 },
        pricingCurrency: { type: String, default: "ETB" },

        status: {
            type: String,
            required: true,
            enum: [
                "PENDING",
                "CONFIRMED",
                "EXPIRED",
                "CANCELLED",
                "CHECKED_IN",
                "CHECKED_OUT"
            ],
            default: "PENDING",
            index: true
        },

        specialRequests: {
            type: String,
            trim: true,
            maxlength: 1000
        },
        holdExpiresAt: {
            type: Date,
            default: null,
            index: true,
        },
        idempotencyScope: { type: String, default: null },
        idempotencyKeyHash: { type: String, default: null },
        idempotencyRequestHash: { type: String, default: null }
    },
    {
        timestamps: true
    }
);

reservationSchema.index({
    room: 1,
    checkInDate: 1,
    checkOutDate: 1,
    status: 1
});
reservationSchema.index(
    { idempotencyScope: 1, idempotencyKeyHash: 1 },
    { unique: true, partialFilterExpression: { idempotencyKeyHash: { $type: "string" } } },
);

export default mongoose.model("Reservation", reservationSchema);
