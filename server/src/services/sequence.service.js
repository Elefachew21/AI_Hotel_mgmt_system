import Counter from "../models/Counter.js";

export const ensureSequenceInitialized = async (sequenceKey, initialSequence = 1000) => {
  if (initialSequence !== 1000) {
    const exists = await Counter.exists({ _id: sequenceKey });
    if (!exists) {
      try {
        await Counter.updateOne(
          { _id: sequenceKey },
          { $setOnInsert: { sequence: initialSequence } },
          { upsert: true },
        );
      } catch (error) {
        if (error?.code !== 11000) throw error;
      }
    }
  }
};

export const getNextSequence = async (
  sequenceKey,
  session = null,
  initialSequence = 1000,
) => {
  await ensureSequenceInitialized(sequenceKey, initialSequence);
  const counter = await Counter.findOneAndUpdate(
    { _id: sequenceKey },
    {
      $inc: {
        sequence: 1
      },
    },
    {
      new: true,
      upsert: initialSequence === 1000,
      setDefaultsOnInsert: true,
      session
    }
  );

  return counter.sequence;
};
export const generateOrderNumber = async (session = null) => {
  const sequence = await getNextSequence(
    "FOOD_ORDER",
    session
  );

  return `ORD_${sequence}`;
};
export const generateKotNumber = async (session = null) => {
  const sequence = await getNextSequence("KITCHEN_ORDER_TICKET", session);

  return `KOT_${sequence}`;
};
export const generateHousekeepingTaskNumber = async (session = null) => {
   const sequence = await getNextSequence(
          "HOUSEKEEPING_TASK",
          session
  );
  return `HK_${sequence}`;
}
export const generateMaintenanceRequestNumber = async (session = null) => {
  const sequence = await getNextSequence("MAINTENANCE_REQUEST", session);
  return `MR_${sequence}`;
};
export const generateReservationNumber = async (session = null) => {
  const sequence = await getNextSequence("RESERVATION", session, 0);
  return `RES_${String(sequence).padStart(4, "0")}`;
};
export const generateGroupReservationNumber = async (session = null) => {
  const sequence = await getNextSequence("GROUP_RESERVATION", session, 0);
  return `GRP_${String(sequence).padStart(4, "0")}`;
};
