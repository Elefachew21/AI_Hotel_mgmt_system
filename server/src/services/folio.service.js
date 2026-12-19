import mongoose from "mongoose";
import Folio from "../models/Folio.js";
import FolioItem from "../models/FolioItem.js";
import Payment from "../models/Payment.js";
import ChapaPaymentAttempt from "../models/ChapaPaymentAttempt.js";
import Reservation from "../models/Reservation.js";
import GroupReservation from "../models/GroupReservation.js";
import { assertActivePermission } from "./permission.service.js";
import { recordAuditEvent } from "./auditLog.service.js";
import { resolveChargeFolio } from "./folio.routing.service.js";
import { synchronizeGroupReservationStatus } from "./groupReservation.lifecycle.service.js";

 const createFolioForReservation = async (
  reservationId,
  userId,
  session = null
) => {
  const reservation = await Reservation.findById(reservationId)
    .session(session);

  if (!reservation) {
    const error = new Error("Reservation not found");
    error.statusCode = 404;
    throw error;
  }

  const existingFolio = await Folio.findOne({
    reservation: reservationId
  }).session(session);

  if (existingFolio) {
    return existingFolio;
  }

  const [folio] = await Folio.create(
    [
      {
        reservation: reservation._id,
        customer: reservation.customer,
        status: "OPEN"
      }
    ],
    { session }
  );

  return folio;
};

 const getFolioTotals = async (folioId, session = null) => {
  const [chargeResult, paymentResult] = await Promise.all([
    FolioItem.aggregate([
      {
        $match: {
          folio: new mongoose.Types.ObjectId(folioId)
        }
      },
      {
        $group: {
          _id: null,
          totalCharges: {
            $sum: "$total"
          }
        }
      }
    ]).session(session),

    Payment.aggregate([
      {
        $match: {
          folio: new mongoose.Types.ObjectId(folioId),
          status: "COMPLETED"
        }
      },
      {
        $group: {
          _id: null,
          totalPaid: {
            $sum: "$amount"
          }
        }
      }
    ]).session(session)
  ]);
 
   
   
  const totalCharges = chargeResult[0]?.totalCharges || 0;
  const totalPaid = paymentResult[0]?.totalPaid || 0;

  const balanceDue = totalCharges - totalPaid;

  return {
    totalCharges,
    totalPaid,
    balanceDue: Math.max(balanceDue, 0),
    overpaidAmount: Math.max(-balanceDue, 0)
  };
};

const lockFolioForFinancialOperation = async (folio, session, { allowClosed = false } = {}) => {
  const expectedSequence = Number.isInteger(folio.paymentSequence)
    ? folio.paymentSequence
    : 0;
  const locked = await Folio.findOneAndUpdate(
    {
      _id: folio._id,
      status: allowClosed ? { $in: ["OPEN", "CLOSED"] } : "OPEN",
      $or: [
        { paymentSequence: expectedSequence },
        { paymentSequence: { $exists: false } },
      ],
    },
    { $inc: { paymentSequence: 1 } },
    { new: true, session },
  );

  if (!locked) {
    const error = new Error("The folio changed; retry the financial operation");
    error.statusCode = 409;
    throw error;
  }

  return locked;
};
 const addRoomCharge = async (
  reservationId,
  userId,
  session = null
) => {
  const run = async (activeSession) => {
    const reservation = await Reservation.findById(reservationId)
      .session(activeSession);

    if (!reservation) {
      const error = new Error("Reservation not found");
      error.statusCode = 404;
      throw error;
    }

    await createFolioForReservation(
      reservationId,
      userId,
      activeSession
    );

    const routing = await resolveChargeFolio({ reservation, session: activeSession });
    const { folio } = routing;

    const existingRoomChargeQuery = {
      folio: folio._id,
      type: "ROOM",
      sourceType: "ROOM",
      sourceId: reservation.room,
    };
    if (routing.isMaster) existingRoomChargeQuery.originReservation = reservation._id;
    const existingRoomCharge = await FolioItem.findOne(existingRoomChargeQuery).session(activeSession);

    if (existingRoomCharge) {
      return existingRoomCharge;
    }

    const millisecondsPerDay = 1000 * 60 * 60 * 24;

    const nights = Math.ceil(
      (reservation.checkOutDate - reservation.checkInDate) /
        millisecondsPerDay
    );

    // The reservation total is locked with configured tax and service charge.
    const total = Number(reservation.totalAmount ?? (nights * reservation.pricePerNight));

    const [folioItem] = await FolioItem.create(
      [
        {
          folio: folio._id,
          type: "ROOM",
          description: `Room charge for ${nights} night(s)`,
          quantity: nights,
          unitPrice: Number((total / nights).toFixed(2)),
          total,
          sourceType: "ROOM",
          sourceId: reservation.room,
          ...(routing.isMaster ? { originReservation: reservation._id } : {}),
          createdBy: userId
        }
      ],
      { session: activeSession }
    );

    const expectedSequence = Number.isInteger(folio.paymentSequence)
      ? folio.paymentSequence
      : 0;
    const sequenceUpdated = await Folio.findOneAndUpdate(
      {
        _id: folio._id,
        status: "OPEN",
        $or: [
          { paymentSequence: expectedSequence },
          { paymentSequence: { $exists: false } },
        ],
      },
      { $inc: { paymentSequence: 1 } },
      { new: true, session: activeSession },
    );

    if (!sequenceUpdated) {
      const error = new Error("The folio changed; retry the charge");
      error.statusCode = 409;
      throw error;
    }

    return folioItem;
  };

  if (session) return run(session);

  const ownedSession = await mongoose.startSession();
  try {
    let result;
    await ownedSession.withTransaction(async () => {
      result = await run(ownedSession);
    });
    return result;
  } finally {
    await ownedSession.endSession();
  }
};
 const getFolioByReservation = async ({ actor, reservationId }) => {
  assertActivePermission(actor, "folios:read");
  const folio = await Folio.findOne({
    reservation: reservationId
  })
    .populate({
      path: "reservation",
      populate: [
        { path: "customer" },
        { path: "room" }
      ]
    })
    .populate("customer")
    .lean();

  if (!folio) {
    const error = new Error("Folio not found for this reservation");
    error.statusCode = 404;
    throw error;
  }

  const [items, payments, totals] = await Promise.all([
    FolioItem.find({ folio: folio._id })
      .populate("createdBy", "firstName lastName role")
      .sort({ createdAt: 1 })
      .lean(),

    Payment.find({ folio: folio._id })
      .populate("receivedBy", "firstName lastName role")
      .sort({ createdAt: 1 })
      .lean(),

    getFolioTotals(folio._id)
  ]);

  const chapaAttempts = await ChapaPaymentAttempt.find({ payment: { $in: payments.map((payment) => payment._id) } })
    .select("payment chapaReference merchantReference")
    .lean();
  const chapaByPayment = new Map(chapaAttempts.map((attempt) => [String(attempt.payment), attempt]));
  const paymentsWithProviderReference = payments.map((payment) => {
    const attempt = chapaByPayment.get(String(payment._id));
    return attempt ? { ...payment, providerReference: attempt.chapaReference, merchantReference: attempt.merchantReference } : payment;
  });

  return {
    folio,
    items,
    payments: paymentsWithProviderReference,
    totals
  };
};
 const closeFolio = async ({ actor, folioId, idempotency = null }) => {
  assertActivePermission(actor, "folios:close");
  const session = await mongoose.startSession();
  let closedFolioId;

  try {
    await session.withTransaction(async () => {
      const folio = await Folio.findById(folioId)
        .select("+closureIdempotencyScope +closureIdempotencyKeyHash +closureIdempotencyRequestHash")
        .session(session);

      if (!folio) {
        const error = new Error("Folio not found");
        error.statusCode = 404;
        throw error;
      }

      const hasReservation = folio.reservation != null;
      const hasGroupReservation = folio.groupReservation != null;
      if (hasReservation === hasGroupReservation) {
        const error = new Error("Folio must belong to exactly one reservation or group reservation");
        error.statusCode = 409;
        throw error;
      }

      if (hasGroupReservation) {
        const group = await GroupReservation.findById(folio.groupReservation).session(session);
        if (!group || String(group.masterFolio) !== String(folio._id)) {
          const error = new Error("Folio is not the registered Master Folio for its group");
          error.statusCode = 409;
          throw error;
        }

        await synchronizeGroupReservationStatus({ groupId: group._id, session });
        const members = await Reservation.find({ groupReservation: group._id }).select("status").session(session);
        const allTerminal = members.length > 0 && members.every((member) => ["CHECKED_OUT", "CANCELLED"].includes(member.status));
        if (!allTerminal) {
          const error = new Error("Master Folio cannot be closed while group reservations remain active");
          error.statusCode = 409;
          throw error;
        }
      }

      const matchesCommittedClosure =
        folio.status === "CLOSED" &&
        idempotency?.scope &&
        folio.closureIdempotencyScope === idempotency.scope &&
        folio.closureIdempotencyKeyHash === idempotency.keyHash &&
        folio.closureIdempotencyRequestHash === idempotency.requestHash;

      if (matchesCommittedClosure) {
        closedFolioId = folio._id;
        return;
      }

      if (folio.status !== "OPEN") {
        const error = new Error(
          `Folio cannot be closed from ${folio.status} status`
        );
        error.statusCode = 409;
        throw error;
      }

      const totals = await getFolioTotals(folioId, session);

      if (totals.balanceDue > 0) {
        const error = new Error(
          `Cannot close folio. Outstanding balance is ${totals.balanceDue}`
        );
        error.statusCode = 409;
        throw error;
      }

      const expectedSequence = Number.isInteger(folio.paymentSequence)
        ? folio.paymentSequence
        : 0;
      const update = {
        $set: {
          status: "CLOSED",
          closedAt: new Date(),
          closedBy: actor.id,
          closureIdempotencyScope: idempotency?.scope ?? null,
          closureIdempotencyKeyHash: idempotency?.keyHash ?? null,
          closureIdempotencyRequestHash: idempotency?.requestHash ?? null,
        },
        $inc: { paymentSequence: 1 },
      };
      const closed = await Folio.findOneAndUpdate(
        {
          _id: folio._id,
          status: "OPEN",
          $or: [
            { paymentSequence: expectedSequence },
            { paymentSequence: { $exists: false } },
          ],
        },
        update,
        { new: true, session },
      );

      if (!closed) {
        const error = new Error("The folio changed; retry closure");
        error.statusCode = 409;
        throw error;
      }

      closedFolioId = closed._id;
      await recordAuditEvent({
        actor: actor.id,
        actorRole: actor.roleRef?.name || actor.role,
        action: "FOLIO_CLOSED",
        resourceType: "Folio",
        resourceId: closed._id,
        details: { balanceDue: totals.balanceDue },
        session,
      });
    });

    return Folio.findById(closedFolioId);
  } finally {
    await session.endSession();
  }
};
export {
  createFolioForReservation,
  getFolioTotals,
  lockFolioForFinancialOperation,
  addRoomCharge,
  getFolioByReservation,
  closeFolio,
};
