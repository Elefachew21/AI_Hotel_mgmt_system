import mongoose from "mongoose";
import Reservation from "../models/Reservation.js";
import Customer from "../models/Customer.js";
import Room from "../models/Room.js";
import { resolveActiveRoomType } from "./roomType.service.js";
import { assertActivePermission } from "./permission.service.js";
import { ensureSequenceInitialized, generateReservationNumber } from "./sequence.service.js";
import GroupReservation from "../models/GroupReservation.js";
import User from "../models/User.js";
import { recordAuditEvent } from "./auditLog.service.js";
import Folio from "../models/Folio.js";
import { getFolioTotals } from "./folio.service.js";
import { calculateCharges, getPricingSettings } from "./pricing.service.js";

export const RESERVATION_HOLD_MS = 30 * 60 * 1000;
const BLOCKING_STATUS = ["CONFIRMED", "CHECKED_IN"];
const error = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parseDateBoundary = (value, endOfDay = false) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw error("Reservation date filters must use YYYY-MM-DD.", 400);
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!Number.isFinite(date.getTime())) throw error("Reservation date filter is invalid.", 400);
    if (endOfDay) date.setUTCDate(date.getUTCDate() + 1);
    return date;
};

export const listReservations = async ({ page = 1, limit = 25, search = "", status = "", paymentStatus = "", checkInFrom = "", checkInTo = "", checkOutFrom = "", checkOutTo = "", customerId = "", roomId = "", roomTypeId = "", reservationType = "" } = {}) => {
    const currentPage = Math.max(1, Number.parseInt(page, 10) || 1);
    const pageSize = Math.min(Math.max(Number.parseInt(limit, 10) || 25, 1), 100);
    const normalizedSearch = typeof search === "string" ? search.trim().slice(0, 100) : "";
    const normalizedStatus = typeof status === "string" ? status.trim().toUpperCase() : "";
    const normalizedPaymentStatus = typeof paymentStatus === "string" ? paymentStatus.trim().toUpperCase() : "";
    const filters = {};
    const andFilters = [];
    const statuses = ["PENDING", "CONFIRMED", "EXPIRED", "CANCELLED", "CHECKED_IN", "CHECKED_OUT"];
    if (normalizedStatus && !statuses.includes(normalizedStatus)) throw error("Reservation status filter is invalid.", 400);
    if (normalizedStatus) andFilters.push({ status: normalizedStatus });
    if (normalizedPaymentStatus && !["PAID", "PARTIAL", "PENDING"].includes(normalizedPaymentStatus)) throw error("Payment status filter is invalid.", 400);

    for (const [value, label] of [[customerId, "Customer"], [roomId, "Room"], [roomTypeId, "Room type"]]) {
        if (value && !mongoose.isValidObjectId(value)) throw error(`${label} filter is invalid.`, 400);
    }
    if (customerId) andFilters.push({ customer: customerId });
    if (roomId) andFilters.push({ room: roomId });
    if (roomTypeId) {
        const rooms = await Room.find({ roomTypeRef: roomTypeId }).select("_id").lean();
        andFilters.push({ room: { $in: rooms.map((room) => room._id) } });
    }
    if (reservationType === "individual") andFilters.push({ groupReservation: null });
    if (reservationType === "group") andFilters.push({ groupReservation: { $ne: null } });
    if (reservationType && !["individual", "group"].includes(reservationType)) throw error("Reservation type filter is invalid.", 400);

    const dateFilters = {};
    if (checkInFrom) dateFilters.checkInDate = { ...(dateFilters.checkInDate || {}), $gte: parseDateBoundary(checkInFrom) };
    if (checkInTo) dateFilters.checkInDate = { ...(dateFilters.checkInDate || {}), $lt: parseDateBoundary(checkInTo, true) };
    if (checkOutFrom) dateFilters.checkOutDate = { ...(dateFilters.checkOutDate || {}), $gte: parseDateBoundary(checkOutFrom) };
    if (checkOutTo) dateFilters.checkOutDate = { ...(dateFilters.checkOutDate || {}), $lt: parseDateBoundary(checkOutTo, true) };
    if (checkInFrom && checkInTo && parseDateBoundary(checkInFrom) > parseDateBoundary(checkInTo, true)) throw error("Check-in date range is invalid.", 400);
    if (checkOutFrom && checkOutTo && parseDateBoundary(checkOutFrom) > parseDateBoundary(checkOutTo, true)) throw error("Check-out date range is invalid.", 400);
    if (Object.keys(dateFilters).length) andFilters.push(dateFilters);

    if (normalizedSearch) {
        const expression = escapeRegex(normalizedSearch);
        const [customers, groups, rooms] = await Promise.all([
            Customer.find({ $or: [
                { firstName: { $regex: expression, $options: "i" } },
                { lastName: { $regex: expression, $options: "i" } },
                { email: { $regex: expression, $options: "i" } },
                { phone: { $regex: expression, $options: "i" } },
                { $expr: { $regexMatch: { input: { $concat: ["$firstName", " ", "$lastName"] }, regex: expression, options: "i" } } },
            ] }).select("_id").lean(),
            GroupReservation.find({ $or: [{ groupNumber: { $regex: expression, $options: "i" } }, { name: { $regex: expression, $options: "i" } }] }).select("_id").lean(),
            Room.find({ roomNumber: { $regex: expression, $options: "i" } }).select("_id").lean(),
        ]);
        andFilters.push({ $or: [
            { reservationNumber: { $regex: expression, $options: "i" } },
            { customer: { $in: customers.map((customer) => customer._id) } },
            { room: { $in: rooms.map((room) => room._id) } },
            { groupReservation: { $in: groups.map((group) => group._id) } },
        ] });
    }
    if (andFilters.length) filters.$and = andFilters;

    if (normalizedPaymentStatus) {
        const allMatchingReservations = await Reservation.find(filters).select("_id totalAmount").lean();
        const matchingFolios = allMatchingReservations.length
            ? await Folio.find({ reservation: { $in: allMatchingReservations.map((reservation) => reservation._id) } }).select("_id reservation").lean()
            : [];
        const totals = await Promise.all(matchingFolios.map(async (folio) => [String(folio.reservation), await getFolioTotals(folio._id)]));
        const totalsByReservation = new Map(totals);
        const matchingReservationIds = allMatchingReservations.filter((reservation) => {
            const currentTotals = totalsByReservation.get(String(reservation._id));
            const totalCharges = currentTotals?.totalCharges ?? reservation.totalAmount ?? 0;
            const amountPaid = currentTotals?.totalPaid ?? 0;
            const balanceDue = currentTotals?.balanceDue ?? totalCharges;
            const currentStatus = balanceDue <= 0 ? "PAID" : amountPaid > 0 ? "PARTIAL" : "PENDING";
            return currentStatus === normalizedPaymentStatus;
        }).map((reservation) => reservation._id);
        filters._id = { $in: matchingReservationIds };
    }

    const skip = (currentPage - 1) * pageSize;
    const [reservations, totalReservations] = await Promise.all([
        Reservation.find(filters)
            .select("reservationNumber customer room groupReservation billingMode checkInDate checkOutDate numberOfGuests pricePerNight totalAmount baseAmount taxAmount serviceChargeAmount pricingTaxRate pricingServiceChargeRate pricingCurrency status createdAt")
            .populate("customer", "firstName lastName email phone")
            .populate({ path: "room", select: "roomNumber roomType roomTypeRef", populate: { path: "roomTypeRef", select: "name code" } })
            .populate("groupReservation", "groupNumber name status billingMode")
            .sort({ checkInDate: 1, createdAt: -1, _id: -1 })
            .skip(skip).limit(pageSize).lean(),
        Reservation.countDocuments(filters),
    ]);
    const folios = reservations.length
        ? await Folio.find({ reservation: { $in: reservations.map((reservation) => reservation._id) } }).select("_id reservation").lean()
        : [];
    const folioTotals = await Promise.all(folios.map(async (folio) => [String(folio.reservation), await getFolioTotals(folio._id)]));
    const totalsByReservation = new Map(folioTotals);
    const reservationsWithPayment = reservations.map((reservation) => {
        const totals = totalsByReservation.get(String(reservation._id));
        const totalCharges = totals?.totalCharges ?? reservation.totalAmount ?? 0;
        const amountPaid = totals?.totalPaid ?? 0;
        const balanceDue = totals?.balanceDue ?? totalCharges;
        return {
            ...reservation,
            paymentStatus: balanceDue <= 0 ? "PAID" : amountPaid > 0 ? "PARTIAL" : "PENDING",
            totalCharges,
            amountPaid,
            balanceDue,
        };
    });
    return { reservations: reservationsWithPayment, pagination: { totalReservations, currentPage, pageSize, totalPages: Math.ceil(totalReservations / pageSize), hasNextPage: currentPage * pageSize < totalReservations, hasPreviousPage: currentPage > 1 } };
};

export const getReservationById = async (reservationId) => {
    if (!mongoose.isValidObjectId(reservationId)) throw error("Reservation ID is invalid.", 400);
    const reservation = await Reservation.findById(reservationId)
        .select("reservationNumber customer room groupReservation billingMode billingVersion checkInDate checkOutDate numberOfGuests pricePerNight totalAmount baseAmount taxAmount serviceChargeAmount pricingTaxRate pricingServiceChargeRate pricingCurrency status specialRequests holdExpiresAt createdAt updatedAt checkedInAt checkedOutAt")
        .populate("customer", "firstName lastName email phone")
        .populate({ path: "room", select: "roomNumber roomType roomTypeRef floor capacity pricePerNight", populate: { path: "roomTypeRef", select: "name code currency" } })
        .populate("groupReservation", "groupNumber name status billingMode masterFolio")
        .lean();
    if (!reservation) throw error("Reservation not found.", 404);
    return reservation;
};

export const expirePendingReservations = async ({ roomId, now = new Date(), session = null } = {}) => {
    const query = Reservation.updateMany(
        {
            room: roomId,
            status: "PENDING",
            holdExpiresAt: { $ne: null, $lte: now },
        },
        { $set: { status: "EXPIRED" } },
    );
    if (session) query.session(session);
    return query;
};

// Expiration is deliberately a state transition rather than a TTL delete. The
// reservation remains available for history and reporting, while availability
// queries also exclude expired holds immediately when this worker is delayed.
export const expireDuePendingReservations = async ({ now = new Date(), limit = 100 } = {}) => {
    const expired = [];
    for (let index = 0; index < limit; index += 1) {
        const reservation = await Reservation.findOneAndUpdate(
            {
                status: "PENDING",
                holdExpiresAt: { $ne: null, $lte: now },
            },
            { $set: { status: "EXPIRED" } },
            { new: true, sort: { holdExpiresAt: 1, _id: 1 } },
        ).select("_id room holdExpiresAt").lean();

        if (!reservation) break;
        expired.push(reservation);
        await recordAuditEvent({
            action: "RESERVATION_EXPIRED",
            resourceType: "Reservation",
            resourceId: reservation._id,
            details: {
                roomId: reservation.room,
                holdExpiresAt: reservation.holdExpiresAt,
                reason: "PAYMENT_HOLD_EXPIRED",
            },
        });
    }
    return expired;
};

export const findOverlappingBlockingReservation = async ({ roomId, checkInDate, checkOutDate, now = new Date(), excludeId = null, includePending = true, session = null }) => {
    const blockingStatuses = [
        { status: { $in: BLOCKING_STATUS } },
        ...(includePending ? [{ status: "PENDING", holdExpiresAt: { $ne: null, $gt: now } }] : []),
    ];
    const filter = {
        room: roomId,
        ...(excludeId ? { _id: { $ne: excludeId } } : {}),
        $or: blockingStatuses,
        checkInDate: { $lt: checkOutDate },
        checkOutDate: { $gt: checkInDate },
    };
    const query = Reservation.findOne(filter);
    if (session) query.session(session);
    return query;
};

export const acquireRoomBookingLock = async (roomId, session) => {
    const room = await Room.findOneAndUpdate(
        { _id: roomId, isActive: true },
        { $inc: { bookingVersion: 1 } },
        { new: true, session },
    );
    if (!room) throw error("Room not found", 404);
    return room;
};

export const assertRoomTypeAvailableForNewReservation = async (room, session) => {
    if (room.roomTypeRef) await resolveActiveRoomType(room.roomTypeRef, session);
};

const assertRoomOperationallyEligible = (room, checkInDate, now = new Date()) => {
    if (["OUT_OF_SERVICE", "DIRTY", "CLEANING"].includes(room.status)) throw error("The selected room is not available for reservation", 409);
    if (checkInDate <= now && ["OCCUPIED", "RESERVED"].includes(room.status)) throw error("The selected room is not available for the requested check-in", 409);
};

export const listGuestAvailableRooms = async ({ roomTypeId = "", checkInDate, checkOutDate, numberOfGuests } = {}) => {
    if (roomTypeId && !mongoose.isValidObjectId(roomTypeId)) throw error("Room type is invalid", 400);
    if (roomTypeId) await resolveActiveRoomType(roomTypeId);
    const start = new Date(checkInDate); const end = new Date(checkOutDate); const guests = Number(numberOfGuests); const pricingSettings = await getPricingSettings();
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) throw error("Check-out must be after check-in", 400);
    if (!Number.isInteger(guests) || guests < 1) throw error("Guest count is invalid", 400);
    const filter = { isActive: true, capacity: { $gte: guests }, status: { $nin: ["OUT_OF_SERVICE", "DIRTY", "CLEANING"] } };
    if (roomTypeId) filter.roomTypeRef = roomTypeId;
    const rooms = await Room.find(filter).select("roomNumber roomType roomTypeRef capacity pricePerNight description").populate({ path: "roomTypeRef", select: "name code currency isActive description bedConfiguration", populate: { path: "bedConfiguration.bedType", select: "name code" } }).sort({ roomNumber: 1, _id: 1 }).lean();
    const now = new Date(); const available = [];
    for (const room of rooms) {
        if (room.roomTypeRef?.isActive === false) continue;
        try { assertRoomOperationallyEligible(room, start, now); await expirePendingReservations({ roomId: room._id, now }); const overlap = await findOverlappingBlockingReservation({ roomId: room._id, checkInDate: start, checkOutDate: end, now }); if (!overlap) available.push(room); } catch { /* omit ineligible rooms */ }
    }
    return available.map((room) => ({ ...room, pricing: calculateCharges(room.pricePerNight, pricingSettings) }));
};

const UPDATEABLE_RESERVATION_STATUSES = ["PENDING", "CONFIRMED"];

export const updateReservation = async ({
    actor,
    reservationId,
    customerId,
    roomId,
    checkInDate,
    checkOutDate,
    numberOfGuests,
    specialRequests,
}) => {
    assertActivePermission(actor, "reservations:update");
    if (!mongoose.isValidObjectId(reservationId)) throw error("Reservation ID is invalid", 400);

    const session = await mongoose.startSession();
    let updatedReservation;
    try {
        await session.withTransaction(async () => {
            const reservation = await Reservation.findById(reservationId).session(session);
            if (!reservation) throw error("Reservation Not Found", 404);
            if (!UPDATEABLE_RESERVATION_STATUSES.includes(reservation.status)) {
                throw error("This reservation cannot be updated in its current status", 409);
            }
            if (reservation.groupReservation) {
                throw error("Group reservation members must be updated through the group reservation workflow", 409);
            }

            const nextCustomerId = customerId ?? reservation.customer;
            const nextRoomId = roomId ?? reservation.room;
            const nextCheckInDate = checkInDate ?? reservation.checkInDate;
            const nextCheckOutDate = checkOutDate ?? reservation.checkOutDate;
            const nextGuestCount = numberOfGuests ?? reservation.numberOfGuests;
            if (nextCheckOutDate <= nextCheckInDate) throw error("Check-out must be after check-in", 400);

            const customer = await Customer.findById(nextCustomerId).session(session);
            if (!customer) throw error("Customer Not Found", 404);

            const oldRoomId = reservation.room.toString();
            const nextRoomIdString = nextRoomId.toString();
            const roomIds = [...new Set([oldRoomId, nextRoomIdString])].sort();
            const lockedRooms = new Map();
            for (const id of roomIds) lockedRooms.set(id, await acquireRoomBookingLock(id, session));
            const room = lockedRooms.get(nextRoomIdString);
            await assertRoomTypeAvailableForNewReservation(room, session);
            assertRoomOperationallyEligible(room, nextCheckInDate);
            if (nextGuestCount > room.capacity) throw error(`Room capacity is ${room.capacity} guest(s)`, 409);

            const now = new Date();
            await expirePendingReservations({ roomId: nextRoomId, now, session });
            const overlappingReservation = await findOverlappingBlockingReservation({
                roomId: nextRoomId,
                checkInDate: nextCheckInDate,
                checkOutDate: nextCheckOutDate,
                now,
                excludeId: reservation._id,
                session,
            });
            if (overlappingReservation) throw error("Room is already reserved for the selected dates", 409);

            reservation.customer = nextCustomerId;
            reservation.room = nextRoomId;
            reservation.checkInDate = nextCheckInDate;
            reservation.checkOutDate = nextCheckOutDate;
            reservation.numberOfGuests = nextGuestCount;
            if (specialRequests !== undefined) reservation.specialRequests = specialRequests;
            const nights = calculateNights(nextCheckInDate, nextCheckOutDate);
            reservation.pricePerNight = room.pricePerNight;
            const charges = calculateCharges(nights * room.pricePerNight, await getPricingSettings(session));
            reservation.baseAmount = charges.baseAmount;
            reservation.taxAmount = charges.taxAmount;
            reservation.serviceChargeAmount = charges.serviceChargeAmount;
            reservation.pricingTaxRate = charges.taxRate;
            reservation.pricingServiceChargeRate = charges.serviceChargeRate;
            reservation.pricingCurrency = charges.currency;
            reservation.totalAmount = charges.totalAmount;
            reservation.updatedAt = now;
            updatedReservation = await reservation.save({ session });
        });
    } finally {
        await session.endSession();
    }
    return updatedReservation;
};
const calculateNights = (checkInDate, checkOutDate) => {
    const milliSecondsPerDay = 1000 * 60 * 60 * 24;
    return Math.ceil(
        (checkOutDate.getTime() - checkInDate.getTime()) / milliSecondsPerDay);
    
};
const createReservation = async({
    actor,
    customerId,
    roomId,
    checkInDate,
    checkOutDate,
    numberOfGuests,
    specialRequests,
    idempotency = null,
    allowGuest = false,
}) => {
    if (allowGuest) {
        if (actor?.role !== "GUEST") throw error("Only guest accounts may use guest booking", 403);
    } else {
        assertActivePermission(actor, "reservations:create");
    }
    if (idempotency?.keyHash) {
        const existing = await Reservation.findOne({
            idempotencyScope: idempotency.scope,
            idempotencyKeyHash: idempotency.keyHash,
        });
        if (existing) return existing;
    }
    await ensureSequenceInitialized("RESERVATION", 0);
    const session = await mongoose.startSession();
    let createdReservation;
    try {
        await session.withTransaction(async () => {
            const customer = await Customer.findById(customerId).session(session);
            if (!customer) throw error("Customer Not Found", 404);

            const room = await acquireRoomBookingLock(roomId, session);
            await assertRoomTypeAvailableForNewReservation(room, session);
            assertRoomOperationallyEligible(room, checkInDate);
            if (numberOfGuests > room.capacity) throw error(`Room capacity is ${room.capacity} guest(s)`, 409);

            const now = new Date();
            await expirePendingReservations({ roomId, now, session });
            const overlappingReservation = await findOverlappingBlockingReservation({ roomId, checkInDate, checkOutDate, now, session });
            if (overlappingReservation) throw error("Room is already reserved for the selected Dates", 409);

            const nights = calculateNights(checkInDate, checkOutDate);
            const charges = calculateCharges(nights * room.pricePerNight, await getPricingSettings(session));
            const reservationNumber = await generateReservationNumber(session);
            const [reservation] = await Reservation.create([{
                reservationNumber,
                customer: customerId,
                room: roomId,
                checkInDate,
                checkOutDate,
                numberOfGuests,
                pricePerNight: room.pricePerNight,
                totalAmount: charges.totalAmount,
                baseAmount: charges.baseAmount,
                taxAmount: charges.taxAmount,
                serviceChargeAmount: charges.serviceChargeAmount,
                pricingTaxRate: charges.taxRate,
                pricingServiceChargeRate: charges.serviceChargeRate,
                pricingCurrency: charges.currency,
                status: "PENDING",
                createdAt: now,
                updatedAt: now,
                holdExpiresAt: new Date(now.getTime() + RESERVATION_HOLD_MS),
                specialRequests,
                idempotencyScope: idempotency?.scope ?? null,
                idempotencyKeyHash: idempotency?.keyHash ?? null,
                idempotencyRequestHash: idempotency?.requestHash ?? null,
            }], { session });
            createdReservation = reservation;
        });
    } catch (failure) {
        if (failure?.code === 11000 && idempotency?.keyHash) {
            const existing = await Reservation.findOne({ idempotencyScope: idempotency.scope, idempotencyKeyHash: idempotency.keyHash });
            if (existing) return existing;
        }
        throw failure;
    } finally {
        await session.endSession();
    }
    return createdReservation;


}

export const createGuestReservation = async ({ actor, roomId, checkInDate, checkOutDate, numberOfGuests, specialRequests, idempotency = null }) => {
    if (actor?.role !== "GUEST") throw error("Only guest accounts may use guest booking", 403);
    const user = await User.findById(actor.id).select("firstName lastName email phone").lean();
    if (!user?.email) throw error("Guest profile could not be loaded", 409);
    let customer = await Customer.findOne({ email: user.email.toLowerCase().trim() }).sort({ _id: 1 });
    if (!customer) customer = await Customer.create({ firstName: user.firstName, lastName: user.lastName, email: user.email, phone: user.phone });
    return createReservation({ actor, customerId: customer._id, roomId, checkInDate, checkOutDate, numberOfGuests, specialRequests, idempotency, allowGuest: true });
};

export {createReservation}
