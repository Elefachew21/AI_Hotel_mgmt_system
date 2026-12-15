import GroupReservation from "../models/GroupReservation.js";
import Reservation from "../models/Reservation.js";
import { emitFeatureEvent } from "../realtime/feature.events.js";

const eventName = (status) => status === "COMPLETED" ? "completed" : status === "CANCELLED" ? "cancelled" : "updated";

export const synchronizeGroupReservationStatus = async ({ groupId, session = null }) => {
  const groupQuery = GroupReservation.findById(groupId);
  const membersQuery = Reservation.find({ groupReservation: groupId }).select("status");
  if (session) {
    groupQuery.session(session);
    membersQuery.session(session);
  }
  const [group, members] = session
    ? [await groupQuery, await membersQuery]
    : await Promise.all([groupQuery, membersQuery]);
  if (!group) return null;
  if (members.length === 0) return { group, changed: false, empty: true };

  const allCancelled = members.every((member) => member.status === "CANCELLED");
  const allFinished = members.every((member) => ["CHECKED_OUT", "CANCELLED"].includes(member.status));
  const nextStatus = allCancelled
    ? "CANCELLED"
    : allFinished && members.some((member) => member.status === "CHECKED_OUT")
      ? "COMPLETED"
      : "ACTIVE";

  if (group.status === nextStatus) return { group, changed: false, empty: false };
  group.status = nextStatus;
  await group.save({ session: session || undefined });
  return { group, changed: true, empty: false };
};

export const emitGroupReservationStatusEvent = ({ groupId, status, actorId }) => {
  emitFeatureEvent("group-reservations", eventName(status), {
    eventId: `group-reservation:${groupId}:${status.toLowerCase()}`,
    resourceId: groupId,
    status,
    occurredAt: new Date().toISOString(),
    actorId,
  });
};
