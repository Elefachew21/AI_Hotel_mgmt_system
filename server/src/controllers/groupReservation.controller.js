import {
  addReservationToGroup,
  cancelGroupReservation,
  createGroupReservation,
  createMasterFolio,
  getGroupBillingSummary,
  getGroupReservation,
  listGroupReservations,
  removeReservationFromGroup,
  updateReservationBillingMode,
} from "../services/groupReservation.service.js";
import { executeIdempotently, toPlain } from "../services/idempotency.service.js";
import { emitFeatureEvent } from "../realtime/feature.events.js";
import { createGroupInvoice, listGroupTransfers, transferCharge } from "../services/groupBilling.service.js";

export const create = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: "group-reservation.create",
      payload: req.body,
      execute: async () => {
        const group = await createGroupReservation({ actor: req.user, ...req.body });
        return { statusCode: 201, resourceId: group._id, body: { success: true, data: { groupReservation: toPlain(group) } } };
      },
    });
    res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
};

export const list = async (req, res, next) => {
  try { res.status(200).json({ success: true, data: await listGroupReservations({ actor: req.user, ...req.query }) }); }
  catch (error) { next(error); }
};

export const get = async (req, res, next) => {
  try { res.status(200).json({ success: true, data: { groupReservation: await getGroupReservation({ actor: req.user, id: req.params.id }) } }); }
  catch (error) { next(error); }
};

export const billing = async (req, res, next) => {
  try { res.status(200).json({ success: true, data: await getGroupBillingSummary({ actor: req.user, id: req.params.id }) }); }
  catch (error) { next(error); }
};

export const createMaster = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: "group-reservation.master-folio.create",
      payload: { groupId: req.params.id },
      execute: async () => {
        const masterFolio = await createMasterFolio({ actor: req.user, groupId: req.params.id });
        return { statusCode: 201, resourceId: masterFolio._id, body: { success: true, data: { masterFolio: toPlain(masterFolio) } } };
      },
    });
    if (!result.replay) {
      emitFeatureEvent("folios", "master-created", {
        eventId: `folio:${result.resourceId}:created`,
        resourceId: result.resourceId,
        occurredAt: new Date().toISOString(),
        actorId: req.user.id,
      });
      emitFeatureEvent("group-reservations", "updated", {
        eventId: `group-reservation:${req.params.id}:master-folio-created`,
        resourceId: req.params.id,
        occurredAt: new Date().toISOString(),
        actorId: req.user.id,
      });
    }
    res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
};

export const updateBillingMode = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: "reservation.billing-mode.update",
      payload: { reservationId: req.params.reservationId, billingMode: req.body.billingMode },
      execute: async () => {
        const reservation = await updateReservationBillingMode({
          actor: req.user,
          reservationId: req.params.reservationId,
          billingMode: req.body.billingMode,
        });
        return { statusCode: 200, resourceId: reservation._id, body: { success: true, data: { reservation: toPlain(reservation) } } };
      },
    });
    if (!result.replay) {
      emitFeatureEvent("group-reservations", "billing-mode-updated", {
        eventId: `reservation:${result.resourceId}:billing-mode-updated`,
        resourceId: result.resourceId,
        billingMode: result.body.data.reservation.billingMode,
        occurredAt: new Date().toISOString(),
        actorId: req.user.id,
      });
    }
    res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
};

export const addMember = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: "group-reservation.member.add",
      payload: { groupId: req.params.id, ...req.body },
      execute: async () => {
        const group = await addReservationToGroup({ actor: req.user, groupId: req.params.id, reservationId: req.body.reservationId });
        return { statusCode: 200, resourceId: group._id, body: { success: true, data: { groupReservation: toPlain(group) } } };
      },
    });
    res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
};

export const removeMember = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: "group-reservation.member.remove",
      payload: { groupId: req.params.id, reservationId: req.params.reservationId },
      execute: async () => {
        const group = await removeReservationFromGroup({ actor: req.user, groupId: req.params.id, reservationId: req.params.reservationId });
        return { statusCode: 200, resourceId: group._id, body: { success: true, data: { groupReservation: toPlain(group) } } };
      },
    });
    res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
};

export const cancel = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: "group-reservation.cancel",
      payload: { groupId: req.params.id },
      execute: async () => {
        const group = await cancelGroupReservation({ actor: req.user, id: req.params.id });
        return { statusCode: 200, resourceId: group._id, body: { success: true, data: { groupReservation: toPlain(group) } } };
      },
    });
    res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
};
export const transfer = async (req, res, next) => { try { res.status(201).json({ success: true, data: { transfer: toPlain(await transferCharge({ actor: req.user, groupId: req.params.id, folioItemId: req.body.folioItemId, reason: req.body.reason })) } }); } catch (error) { next(error); } };
export const transfers = async (req, res, next) => { try { res.json({ success: true, data: { transfers: await listGroupTransfers({ actor: req.user, groupId: req.params.id }) } }); } catch (error) { next(error); } };
export const invoice = async (req, res, next) => { try { res.status(201).json({ success: true, data: { invoice: toPlain(await createGroupInvoice({ actor: req.user, groupId: req.params.id })) } }); } catch (error) { next(error); } };
