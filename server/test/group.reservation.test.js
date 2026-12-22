import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import {
  addReservationToGroup,
  removeReservationFromGroup,
  cancelGroupReservation,
  createGroupReservation,
  createMasterFolio,
  getGroupReservation,
  getGroupBillingSummary,
  updateReservationBillingMode,
} from "../src/services/groupReservation.service.js";
import { synchronizeGroupReservationStatus } from "../src/services/groupReservation.lifecycle.service.js";
import Customer from "../src/models/Customer.js";
import Room from "../src/models/Room.js";
import GroupReservation from "../src/models/GroupReservation.js";
import Reservation from "../src/models/Reservation.js";
import Folio from "../src/models/Folio.js";
import FolioItem from "../src/models/FolioItem.js";
import Payment from "../src/models/Payment.js";
import { createReservation } from "../src/services/reservation.service.js";
import { confirmReservation } from "../src/services/confirmation.service.js";
import { checkInReservation } from "../src/services/checkin.service.js";
import { checkOutReservation } from "../src/services/checkout.service.js";
import { addRoomCharge, getFolioTotals, closeFolio } from "../src/services/folio.service.js";
import { recordPayment } from "../src/services/payment.service.js";

const actor = (permissions = ["group-reservations:create", "group-reservations:read"]) => ({
  id: new mongoose.Types.ObjectId(),
  status: "ACTIVE",
  roleRef: {
    name: "GROUP_OPERATOR",
    isActive: true,
    permissions: permissions.map((key) => ({ key, isActive: true })),
  },
});

const room = (suffix) => Room.create({
  roomNumber: `GRP-${suffix}-${new mongoose.Types.ObjectId()}`,
  roomType: "TEST",
  floor: 1,
  capacity: 2,
  pricePerNight: 100,
});

const customer = (label) => Customer.create({
  firstName: label,
  lastName: "Guest",
  email: `${label.toLowerCase()}-${new mongoose.Types.ObjectId()}@example.invalid`,
});

const groupInput = (organizer, roomId, memberCustomer = organizer) => ({
  name: `Group-${new mongoose.Types.ObjectId()}`,
  organizerCustomer: organizer._id,
  members: [{
    customerId: memberCustomer._id,
    roomId,
    checkInDate: "2040-01-01",
    checkOutDate: "2040-01-03",
    numberOfGuests: 1,
  }],
});

describe("group reservation foundation", () => {
  it("creates one group with individual numbered reservations and separate billing mode", async () => {
    const organizer = await Customer.create({ firstName: "Organizer", lastName: "Guest", email: `organizer-${new mongoose.Types.ObjectId()}@example.invalid` });
    const guest = await Customer.create({ firstName: "Member", lastName: "Guest", email: `member-${new mongoose.Types.ObjectId()}@example.invalid` });
    const firstRoom = await room("one");
    const secondRoom = await room("two");

    const result = await createGroupReservation({
      actor: actor(),
      name: "Test group",
      organizerCustomer: organizer._id,
      members: [
        { customerId: organizer._id, roomId: firstRoom._id, checkInDate: "2040-01-01", checkOutDate: "2040-01-03", numberOfGuests: 1 },
        { customerId: guest._id, roomId: secondRoom._id, checkInDate: "2040-01-02", checkOutDate: "2040-01-05", numberOfGuests: 1 },
      ],
    });

    expect(result.groupNumber).toBe("GRP_0001");
    expect(result.billingMode).toBe("SEPARATE");
    expect(result.reservations).toHaveLength(2);
    expect(result.memberCount).toBe(2);
    expect(result.reservations.map((reservation) => reservation.reservationNumber)).toEqual(["RES_0001", "RES_0002"]);
    expect(result.reservations.every((reservation) => String(reservation.groupReservation) === String(result._id))).toBe(true);
    const loaded = await getGroupReservation({ actor: actor(), id: result._id });
    expect(loaded.reservations).toHaveLength(2);
  });

  it("rejects missing authorization before creating group data", async () => {
    await expect(createGroupReservation({ actor: actor([]), name: "Denied", organizerCustomer: new mongoose.Types.ObjectId(), members: [] })).rejects.toMatchObject({ statusCode: 403 });
    expect(await GroupReservation.countDocuments({ name: "Denied" })).toBe(0);
    expect(await Reservation.countDocuments({ groupReservation: { $ne: null } })).toBe(2);
  });

  it("rolls back the whole group when a later member is invalid", async () => {
    const organizer = await customer("RollbackOrganizer");
    const validRoom = await room("rollback-valid");
    const beforeGroups = await GroupReservation.countDocuments();
    const beforeReservations = await Reservation.countDocuments();

    await expect(createGroupReservation({
      actor: actor(),
      name: "Rollback group",
      organizerCustomer: organizer._id,
      members: [
        { ...groupInput(organizer, validRoom._id).members[0] },
        { ...groupInput(organizer, new mongoose.Types.ObjectId()).members[0] },
      ],
    })).rejects.toMatchObject({ statusCode: 404 });

    expect(await GroupReservation.countDocuments()).toBe(beforeGroups);
    expect(await Reservation.countDocuments()).toBe(beforeReservations);
  });

  it("rejects overlapping members for the same room while allowing adjacent dates", async () => {
    const organizer = await customer("OverlapOrganizer");
    const sameRoom = await room("same-room");

    await expect(createGroupReservation({
      actor: actor(),
      name: "Overlapping members",
      organizerCustomer: organizer._id,
      members: [
        { customerId: organizer._id, roomId: sameRoom._id, checkInDate: "2040-02-01", checkOutDate: "2040-02-03", numberOfGuests: 1 },
        { customerId: organizer._id, roomId: sameRoom._id, checkInDate: "2040-02-02", checkOutDate: "2040-02-04", numberOfGuests: 1 },
      ],
    })).rejects.toMatchObject({ statusCode: 409 });

    const result = await createGroupReservation({
      actor: actor(),
      name: "Adjacent members",
      organizerCustomer: organizer._id,
      members: [
        { customerId: organizer._id, roomId: sameRoom._id, checkInDate: "2040-03-01", checkOutDate: "2040-03-03", numberOfGuests: 1 },
        { customerId: organizer._id, roomId: sameRoom._id, checkInDate: "2040-03-03", checkOutDate: "2040-03-05", numberOfGuests: 1 },
      ],
    });
    expect(result.reservations).toHaveLength(2);
  });

  it("respects active and expired pending holds", async () => {
    const organizer = await customer("HoldOrganizer");
    const heldRoom = await room("active-hold");
    const held = await createReservation({
      actor: actor(["reservations:create"]),
      customerId: organizer._id,
      roomId: heldRoom._id,
      checkInDate: new Date("2040-01-01"),
      checkOutDate: new Date("2040-01-03"),
      numberOfGuests: 1,
    });
    await expect(createGroupReservation({ actor: actor(), ...groupInput(organizer, heldRoom._id) })).rejects.toMatchObject({ statusCode: 409 });

    await Reservation.updateOne({ _id: held._id }, { $set: { holdExpiresAt: new Date(Date.now() - 1000) } });
    const result = await createGroupReservation({ actor: actor(), ...groupInput(organizer, heldRoom._id) });
    expect(result.reservations).toHaveLength(1);
    expect((await Reservation.findById(held._id)).status).toBe("EXPIRED");
  });

  it("allows only one concurrent overlapping group creation and allows different rooms", async () => {
    const firstOrganizer = await customer("ConcurrentOne");
    const secondOrganizer = await customer("ConcurrentTwo");
    const sharedRoom = await room("concurrent-shared");
    const competing = [
      createGroupReservation({ actor: actor(), ...groupInput(firstOrganizer, sharedRoom._id) }),
      createGroupReservation({ actor: actor(), ...groupInput(secondOrganizer, sharedRoom._id) }),
    ];
    const results = await Promise.allSettled(competing);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")[0].reason.statusCode).toBe(409);

    const firstRoom = await room("concurrent-different-one");
    const secondRoom = await room("concurrent-different-two");
    const different = await Promise.all([
      createGroupReservation({ actor: actor(), ...groupInput(firstOrganizer, firstRoom._id) }),
      createGroupReservation({ actor: actor(), ...groupInput(secondOrganizer, secondRoom._id) }),
    ]);
    expect(new Set(different.map((group) => group.groupNumber)).size).toBe(2);
    expect(new Set(different.flatMap((group) => group.reservations.map((reservation) => reservation.reservationNumber))).size).toBe(2);
  });

  it("attaches an eligible reservation and rejects conflicting or already grouped reservations", async () => {
    const organizer = await customer("AttachOrganizer");
    const standaloneRoom = await room("attach-standalone");
    const groupRoom = await room("attach-group");
    const standalone = await createReservation({
      actor: actor(["reservations:create"]),
      customerId: organizer._id,
      roomId: standaloneRoom._id,
      checkInDate: new Date("2040-04-01"),
      checkOutDate: new Date("2040-04-03"),
      numberOfGuests: 1,
    });
    const group = await createGroupReservation({ actor: actor(), ...groupInput(organizer, groupRoom._id) });
    const attached = await addReservationToGroup({ actor: actor(["group-reservations:update"]), groupId: group._id, reservationId: standalone._id });
    expect(attached.reservations).toHaveLength(2);

    await expect(addReservationToGroup({ actor: actor(["group-reservations:update"]), groupId: group._id, reservationId: standalone._id })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("removes an unfunded member without changing its individual reservation or folio ownership", async () => {
    const organizer = await customer("RemoveMemberOrganizer");
    const firstRoom = await room("remove-member-one");
    const secondRoom = await room("remove-member-two");
    const group = await createGroupReservation({
      actor: actor(),
      ...groupInput(organizer, firstRoom._id),
    });
    const standalone = await createReservation({
      actor: actor(["reservations:create"]),
      customerId: organizer._id,
      roomId: secondRoom._id,
      checkInDate: new Date("2040-09-01"),
      checkOutDate: new Date("2040-09-03"),
      numberOfGuests: 1,
    });
    await addReservationToGroup({ actor: actor(["group-reservations:update"]), groupId: group._id, reservationId: standalone._id });
    const removed = await removeReservationFromGroup({ actor: actor(["group-reservations:update"]), groupId: group._id, reservationId: standalone._id });
    expect(removed.reservations).toHaveLength(1);
    expect((await Reservation.findById(standalone._id)).groupReservation).toBeNull();
    expect(await Folio.findOne({ reservation: standalone._id })).toBeNull();
  });

  it("cancels eligible members and protects checked-in members", async () => {
    const organizer = await customer("CancelOrganizer");
    const cancellableRoom = await room("cancel-eligible");
    const group = await createGroupReservation({ actor: actor(), ...groupInput(organizer, cancellableRoom._id) });
    const cancelled = await cancelGroupReservation({ actor: actor(["group-reservations:cancel"]), id: group._id });
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.reservations[0].status).toBe("CANCELLED");
    await expect(cancelGroupReservation({ actor: actor(["group-reservations:cancel"]), id: group._id })).rejects.toMatchObject({ statusCode: 404 });

    const protectedRoom = await room("cancel-protected");
    const protectedGroup = await createGroupReservation({ actor: actor(), ...groupInput(organizer, protectedRoom._id) });
    await Reservation.updateOne({ _id: protectedGroup.reservations[0]._id }, { $set: { status: "CHECKED_IN" } });
    await expect(cancelGroupReservation({ actor: actor(["group-reservations:cancel"]), id: protectedGroup._id })).rejects.toMatchObject({ statusCode: 409 });
    expect((await GroupReservation.findById(protectedGroup._id)).status).toBe("ACTIVE");
  });

  it("derives lifecycle status from members and is safe to repeat", async () => {
    const organizer = await customer("LifecycleOrganizer");
    const firstRoom = await room("lifecycle-one");
    const secondRoom = await room("lifecycle-two");
    const group = await createGroupReservation({
      actor: actor(),
      name: "Lifecycle group",
      organizerCustomer: organizer._id,
      members: [
        { customerId: organizer._id, roomId: firstRoom._id, checkInDate: "2040-06-01", checkOutDate: "2040-06-03", numberOfGuests: 1 },
        { customerId: organizer._id, roomId: secondRoom._id, checkInDate: "2040-06-01", checkOutDate: "2040-06-03", numberOfGuests: 1 },
      ],
    });
    await Reservation.updateOne({ _id: group.reservations[0]._id }, { $set: { status: "CANCELLED" } });
    expect((await synchronizeGroupReservationStatus({ groupId: group._id })).group.status).toBe("ACTIVE");
    await Reservation.updateOne({ _id: group.reservations[1]._id }, { $set: { status: "CHECKED_OUT" } });
    const completed = await synchronizeGroupReservationStatus({ groupId: group._id });
    expect(completed.group.status).toBe("COMPLETED");
    expect((await synchronizeGroupReservationStatus({ groupId: group._id })).changed).toBe(false);
  });

  it("marks an all-cancelled group cancelled without classifying an empty group as completed", async () => {
    const organizer = await customer("CancelledLifecycle");
    const firstRoom = await room("cancelled-lifecycle-one");
    const group = await createGroupReservation({ actor: actor(), ...groupInput(organizer, firstRoom._id) });
    await Reservation.updateOne({ _id: group.reservations[0]._id }, { $set: { status: "CANCELLED" } });
    expect((await synchronizeGroupReservationStatus({ groupId: group._id })).group.status).toBe("CANCELLED");

    const empty = await GroupReservation.create({ groupNumber: `GRP_EMPTY_${new mongoose.Types.ObjectId()}`, name: "Empty", organizerCustomer: organizer._id, createdBy: actor().id });
    const emptyResult = await synchronizeGroupReservationStatus({ groupId: empty._id });
    expect(emptyResult.empty).toBe(true);
    expect(emptyResult.group.status).toBe("ACTIVE");
  });

  it("synchronizes through confirmation, check-in, and checkout", async () => {
    const organizer = await customer("LifecycleIntegration");
    const lifecycleRoom = await room("lifecycle-integration");
    const checkInDate = new Date();
    checkInDate.setUTCHours(0, 0, 0, 0);
    const checkOutDate = new Date(checkInDate);
    checkOutDate.setUTCDate(checkOutDate.getUTCDate() + 1);
    const permissions = ["group-reservations:create", "reservations:confirm", "reservations:check-in", "reservations:check-out"];
    const group = await createGroupReservation({
      actor: actor(permissions),
      name: "Lifecycle integration",
      organizerCustomer: organizer._id,
      members: [{ customerId: organizer._id, roomId: lifecycleRoom._id, checkInDate, checkOutDate, numberOfGuests: 1 }],
    });
    const reservationId = group.reservations[0]._id;
    await confirmReservation({ actor: actor(permissions), reservationId });
    await checkInReservation({ actor: actor(permissions), reservationId });
    const folio = await Folio.findOne({ reservation: reservationId });
    const totals = await getFolioTotals(folio._id);
    await Payment.create({
      folio: folio._id,
      amount: totals.totalCharges,
      method: "CASH",
      status: "COMPLETED",
      transactionReference: `LIFECYCLE-${new mongoose.Types.ObjectId()}`,
    });
    await checkOutReservation({ actor: actor(permissions), reservationId });
    expect((await GroupReservation.findById(group._id)).status).toBe("COMPLETED");
  });

  it("aggregates separate Folio totals and reports missing Folios", async () => {
    const organizer = await customer("BillingOrganizer");
    const firstRoom = await room("billing-one");
    const secondRoom = await room("billing-two");
    const group = await createGroupReservation({
      actor: actor(),
      name: "Billing group",
      organizerCustomer: organizer._id,
      members: [
        { customerId: organizer._id, roomId: firstRoom._id, checkInDate: "2040-07-01", checkOutDate: "2040-07-03", numberOfGuests: 1 },
        { customerId: organizer._id, roomId: secondRoom._id, checkInDate: "2040-07-01", checkOutDate: "2040-07-03", numberOfGuests: 1 },
      ],
    });
    const firstFolio = await Folio.create({ reservation: group.reservations[0]._id, customer: organizer._id, status: "OPEN" });
    await FolioItem.create({ folio: firstFolio._id, type: "ROOM", description: "Room", quantity: 1, unitPrice: 100, total: 100, sourceType: "ROOM", sourceId: firstRoom._id });
    await Payment.create({ folio: firstFolio._id, amount: 40, method: "CASH", status: "COMPLETED", transactionReference: `BILL-${new mongoose.Types.ObjectId()}` });

    const summary = await getGroupBillingSummary({ actor: actor(["folios:read"]), id: group._id });
    expect(summary.reservations).toHaveLength(2);
    expect(summary.missingFolios).toHaveLength(1);
    expect(summary.totals).toMatchObject({ totalCharges: 100, totalPaid: 40, balanceDue: 60 });
    expect(summary.reservations.find((entry) => entry.folioStatus === "MISSING").totals).toBeNull();
    const master = await createMasterFolio({ actor: actor(["group-reservations:update"]), groupId: group._id });
    expect(master.groupReservation._id.toString()).toBe(group._id.toString());
    const masterSummary = await getGroupBillingSummary({ actor: actor(["folios:read"]), id: group._id });
    expect(masterSummary.masterFolio._id.toString()).toBe(master._id.toString());
    expect(masterSummary.masterFolio.totals.totalCharges).toBe(0);
  });

  it("uses the Master Folio as the authoritative group dashboard total", async () => {
    const organizer = await customer("MasterDashboardOrganizer");
    const firstRoom = await room("master-dashboard-one");
    const group = await createGroupReservation({ actor: actor(), ...groupInput(organizer, firstRoom._id) });
    const master = await createMasterFolio({ actor: actor(["group-reservations:update"]), groupId: group._id });

    await FolioItem.create({
      folio: master._id,
      type: "SERVICE",
      description: "Transferred master charge",
      quantity: 1,
      unitPrice: 7500,
      total: 7500,
      sourceType: "MANUAL",
      originReservation: group.reservations[0]._id,
    });
    await Payment.create({
      folio: master._id,
      amount: 7500,
      method: "CHAPA",
      status: "COMPLETED",
      transactionReference: `GROUP-MASTER-${new mongoose.Types.ObjectId()}`,
    });

    const summary = await getGroupBillingSummary({ actor: actor(["folios:read"]), id: group._id });

    expect(summary.totals).toMatchObject({
      totalCharges: 7500,
      totalPaid: 7500,
      balanceDue: 0,
    });
    expect(summary.masterFolio.totals).toMatchObject(summary.totals);
  });

  it("enforces exactly one Folio owner and creates one concurrent Master Folio", async () => {
    const organizer = await customer("MasterOwner");
    const firstRoom = await room("master-owner-one");
    const group = await createGroupReservation({ actor: actor(), ...groupInput(organizer, firstRoom._id) });

    await expect(Folio.create({ customer: organizer._id })).rejects.toThrow();
    await expect(Folio.create({ reservation: group.reservations[0]._id, groupReservation: group._id, customer: organizer._id })).rejects.toThrow();

    const results = await Promise.allSettled([
      createMasterFolio({ actor: actor(["group-reservations:update"]), groupId: group._id }),
      createMasterFolio({ actor: actor(["group-reservations:update"]), groupId: group._id }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")[0].reason.statusCode).toBe(409);
    expect(await Folio.countDocuments({ groupReservation: group._id })).toBe(1);
  });

  it("supports independent billing modes and rejects unsafe changes after financial activity", async () => {
    const organizer = await customer("BillingModeOrganizer");
    const firstRoom = await room("billing-mode-one");
    const group = await createGroupReservation({ actor: actor(), ...groupInput(organizer, firstRoom._id) });
    const reservationId = group.reservations[0]._id;

    await expect(updateReservationBillingMode({ actor: actor(["group-reservations:update"]), reservationId, billingMode: "MASTER" }))
      .rejects.toMatchObject({ statusCode: 409 });
    const master = await createMasterFolio({ actor: actor(["group-reservations:update"]), groupId: group._id });
    const updated = await updateReservationBillingMode({ actor: actor(["group-reservations:update"]), reservationId, billingMode: "MASTER" });
    expect(updated.billingMode).toBe("MASTER");

    const folio = await Folio.create({ reservation: reservationId, customer: organizer._id });
    await FolioItem.create({ folio: folio._id, type: "OTHER", description: "Existing charge", quantity: 1, unitPrice: 10, total: 10, sourceType: "MANUAL", sourceId: new mongoose.Types.ObjectId() });
    await expect(updateReservationBillingMode({ actor: actor(["group-reservations:update"]), reservationId, billingMode: "INDIVIDUAL" }))
      .rejects.toMatchObject({ statusCode: 409 });
    expect((await GroupReservation.findById(group._id)).masterFolio.toString()).toBe(master._id.toString());
  });

  it("routes room charges to the selected Folio and preserves the origin", async () => {
    const organizer = await customer("RoomRoutingOrganizer");
    const firstRoom = await room("room-routing-individual");
    const individualGroup = await createGroupReservation({ actor: actor(), ...groupInput(organizer, firstRoom._id) });
    const individualItem = await addRoomCharge(individualGroup.reservations[0]._id, actor().id);
    expect(individualItem.folio.toString()).not.toBe(String(individualGroup._id));
    expect(individualItem.originReservation).toBeNull();
    expect(await FolioItem.countDocuments({ folio: individualItem.folio, sourceType: "ROOM" })).toBe(1);

    const masterRoom = await room("room-routing-master");
    const masterGroup = await createGroupReservation({ actor: actor(), ...groupInput(organizer, masterRoom._id) });
    const master = await createMasterFolio({ actor: actor(["group-reservations:update"]), groupId: masterGroup._id });
    await updateReservationBillingMode({ actor: actor(["group-reservations:update"]), reservationId: masterGroup.reservations[0]._id, billingMode: "MASTER" });
    const masterItem = await addRoomCharge(masterGroup.reservations[0]._id, actor().id);
    expect(masterItem.folio.toString()).toBe(master._id.toString());
    expect(masterItem.originReservation.toString()).toBe(masterGroup.reservations[0]._id.toString());
    await addRoomCharge(masterGroup.reservations[0]._id, actor().id);
    expect(await FolioItem.countDocuments({ folio: master._id, sourceType: "ROOM" })).toBe(1);
  });

  it("rejects Master room charges without an open Master Folio", async () => {
    const organizer = await customer("MissingMasterRoom");
    const firstRoom = await room("missing-master-room");
    const group = await createGroupReservation({ actor: actor(), ...groupInput(organizer, firstRoom._id) });
    await Reservation.updateOne({ _id: group.reservations[0]._id }, { $set: { billingMode: "MASTER" } });
    await expect(addRoomCharge(group.reservations[0]._id, actor().id)).rejects.toMatchObject({ statusCode: 409 });

    const master = await createMasterFolio({ actor: actor(["group-reservations:update"]), groupId: group._id });
    await Reservation.updateOne({ _id: group.reservations[0]._id }, { $set: { billingMode: "MASTER" } });
    await Folio.updateOne({ _id: master._id }, { $set: { status: "CLOSED" } });
    await expect(addRoomCharge(group.reservations[0]._id, actor().id)).rejects.toMatchObject({ statusCode: 409 });
  });

  it("records partial and complete payments against a Master Folio only", async () => {
    const organizer = await customer("MasterPayer");
    const firstRoom = await room("master-payer-one");
    const group = await createGroupReservation({ actor: actor(), ...groupInput(organizer, firstRoom._id) });
    const master = await createMasterFolio({ actor: actor(["group-reservations:update"]), groupId: group._id });
    const reservation = group.reservations[0];
    await FolioItem.create({
      folio: master._id,
      type: "SERVICE",
      description: "Master charge",
      quantity: 1,
      unitPrice: 100,
      total: 100,
      sourceType: "MANUAL",
      originReservation: reservation._id,
    });
    const paymentActor = actor(["payments:create"]);
    const paymentsBefore = await Payment.countDocuments();

    await recordPayment({
      actor: paymentActor,
      folioId: master._id,
      amount: 40,
      method: "CASH",
      transactionReference: `MASTER-PAY-1-${new mongoose.Types.ObjectId()}`,
    });
    await recordPayment({
      actor: paymentActor,
      folioId: master._id,
      amount: 60,
      method: "BANK_TRANSFER",
      transactionReference: `MASTER-PAY-2-${new mongoose.Types.ObjectId()}`,
    });

    const totals = await getFolioTotals(master._id);
    expect(totals.balanceDue).toBe(0);
    expect(await Payment.countDocuments({ folio: master._id })).toBe(2);
    expect(await Payment.countDocuments()).toBe(paymentsBefore + 2);

    await expect(recordPayment({
      actor: paymentActor,
      folioId: master._id,
      amount: 1,
      method: "CASH",
      transactionReference: `MASTER-PAY-3-${new mongoose.Types.ObjectId()}`,
    })).rejects.toMatchObject({ statusCode: 400 });

    await Folio.updateOne({ _id: master._id }, { $set: { status: "CLOSED" } });
    await expect(recordPayment({
      actor: paymentActor,
      folioId: master._id,
      amount: 1,
      method: "CASH",
      transactionReference: `MASTER-PAY-4-${new mongoose.Types.ObjectId()}`,
    })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("closes a Master Folio only after the group reaches terminal member states", async () => {
    const organizer = await customer("MasterClosure");
    const firstRoom = await room("master-closure-one");
    const group = await createGroupReservation({ actor: actor(), ...groupInput(organizer, firstRoom._id) });
    const master = await createMasterFolio({ actor: actor(["group-reservations:update"]), groupId: group._id });
    const closingActor = actor(["folios:close"]);

    await expect(closeFolio({ actor: closingActor, folioId: master._id })).rejects.toMatchObject({ statusCode: 409 });
    await Reservation.updateOne({ _id: group.reservations[0]._id }, { $set: { status: "CANCELLED" } });
    const closed = await closeFolio({ actor: closingActor, folioId: master._id, idempotency: { scope: "master-close", keyHash: "master-close-key", requestHash: "master-close-payload" } });
    expect(closed.status).toBe("CLOSED");

    const secondRoom = await room("master-closure-balance");
    const balanceGroup = await createGroupReservation({ actor: actor(), ...groupInput(organizer, secondRoom._id) });
    const balanceMaster = await createMasterFolio({ actor: actor(["group-reservations:update"]), groupId: balanceGroup._id });
    await Reservation.updateOne({ _id: balanceGroup.reservations[0]._id }, { $set: { status: "CHECKED_OUT" } });
    await FolioItem.create({ folio: balanceMaster._id, type: "SERVICE", description: "Outstanding", quantity: 1, unitPrice: 10, total: 10, sourceType: "MANUAL" });
    await expect(closeFolio({ actor: closingActor, folioId: balanceMaster._id })).rejects.toMatchObject({ statusCode: 409 });
  });
});
