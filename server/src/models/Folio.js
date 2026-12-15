import mongoose from "mongoose";
const folioSchema = mongoose.Schema({
    reservation: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Reservation",
        default: null,
    },
    groupReservation: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "GroupReservation",
        default: null,
    },
    customer: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Customer",
        required: true,
        index:true
    },
    status: {
        type: String,
        // CLOSED is the canonical new terminal state. CLOSE is retained for
        // legacy documents until a separately approved data migration.
        enum: ["OPEN", "CLOSED", "CLOSE", "VOID"],
        default: "OPEN",
        index:true
    
    },
    paymentSequence: {
      type: Number,
      required: true,
      default: 0,
    },
     closedAt: {
      type: Date,
      default: null
    },

    closedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    // These fields allow a retried closure to recover the business result if
    // the process stopped after the Folio write but before idempotency was
    // marked successful.
    closureIdempotencyScope: {
      type: String,
      default: null,
      select: false,
    },
    closureIdempotencyKeyHash: {
      type: String,
      default: null,
      select: false,
    },
    closureIdempotencyRequestHash: {
      type: String,
      default: null,
      select: false,
    }
  },
  {
    timestamps: true
    })

folioSchema.pre("validate", function validateOwner() {
  const hasReservation = this.reservation != null;
  const hasGroupReservation = this.groupReservation != null;
  if (hasReservation === hasGroupReservation) {
    this.invalidate("reservation", "A folio must belong to exactly one reservation or group reservation");
    this.invalidate("groupReservation", "A folio must belong to exactly one reservation or group reservation");
  }
});

folioSchema.index(
  { reservation: 1 },
  { unique: true, partialFilterExpression: { reservation: { $type: "objectId" } } },
);
folioSchema.index(
  { groupReservation: 1 },
  { unique: true, partialFilterExpression: { groupReservation: { $type: "objectId" } } },
);

export default mongoose.model("Folio", folioSchema);
