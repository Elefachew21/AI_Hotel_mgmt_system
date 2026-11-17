import mongoose from "mongoose";
import Payment from "../models/Payment.js";
import Folio from "../models/Folio.js";
import { getFolioTotals } from "./folio.service.js";

export const recordPayment = async ({
  folioId,
  amount,
  method,
  transactionReference,
  notes,
  userId,
  idempotency = null,
}) => {
  const session = await mongoose.startSession();
  let paymentId;

  try {
    await session.withTransaction(async () => {
      const folio = await Folio.findById(folioId).session(session);

      if (idempotency?.keyHash) {
        const existing = await Payment.findOne({
          idempotencyScope: idempotency.scope,
          idempotencyKeyHash: idempotency.keyHash,
        }).session(session);
        if (existing) {
          paymentId = existing._id;
          return;
        }
      }

      if (!folio) {
        const error = new Error("Folio not found");
        error.statusCode = 404;
        throw error;
      }

      if (folio.status !== "OPEN") {
        const error = new Error("Cannot record payment on a closed folio");
        error.statusCode = 409;
        throw error;
      }

      const totals = await getFolioTotals(folioId, session);
      if (amount > totals.balanceDue) {
        const error = new Error(
          `Payment exceeds the outstanding balance of ${totals.balanceDue}`,
        );
        error.statusCode = 400;
        throw error;
      }

      // The conditional sequence update serializes concurrent payments for this folio.
      const lockedFolio = await Folio.findOneAndUpdate(
        { _id: folio._id, paymentSequence: folio.paymentSequence },
        { $inc: { paymentSequence: 1 } },
        { new: true, session },
      );
      if (!lockedFolio) {
        const error = new Error("The folio changed; retry the payment");
        error.statusCode = 409;
        throw error;
      }

      const [payment] = await Payment.create(
        [
          {
            folio: folioId,
            amount,
            method,
            transactionReference,
            notes,
            receivedBy: userId,
            status: "COMPLETED",
            idempotencyScope: idempotency?.scope ?? null,
            idempotencyKeyHash: idempotency?.keyHash ?? null,
            idempotencyRequestHash: idempotency?.requestHash ?? null,
          },
        ],
        { session },
      );
      paymentId = payment._id;
    });

    return Payment.findById(paymentId);
  } finally {
    await session.endSession();
  }
};
