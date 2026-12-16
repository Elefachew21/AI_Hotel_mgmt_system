import OperationalSettings from "../models/OperationalSettings.js";
import { assertActivePermission } from "./permission.service.js";
import { recordAuditEvent } from "./auditLog.service.js";

const defaults = {
  hotelName: "Gethéva Hotel",
  contactEmail: "",
  contactPhone: "",
  currency: "ETB",
  checkInTime: "14:00",
  checkOutTime: "12:00",
  taxRate: 0,
  serviceChargeRate: 0,
  cashEnabled: true,
  cbeTransferEnabled: false,
  kitchenAcknowledgmentTargetMinutes: 5,
  kitchenPreparationTargetMinutes: 30,
  kitchenEscalationRepeatMinutes: 30,
  kitchenCollectionTargetMinutes: 5,
  kitchenDefaultEstimateMinutes: 30,
};

const kitchenTimingKeys = [
  "kitchenAcknowledgmentTargetMinutes",
  "kitchenPreparationTargetMinutes",
  "kitchenEscalationRepeatMinutes",
  "kitchenCollectionTargetMinutes",
  "kitchenDefaultEstimateMinutes",
];

export const getOperationalSettings = async ({ actor }) => {
  assertActivePermission(actor, "settings:read");
  let settings = await OperationalSettings.findOne();
  if (!settings) settings = await OperationalSettings.create(defaults);
  return settings;
};

export const updateOperationalSettings = async ({ actor, data, requestId = null }) => {
  assertActivePermission(actor, "settings:update");
  const allowed = ["hotelName", "contactEmail", "contactPhone", "currency", "checkInTime", "checkOutTime", "taxRate", "serviceChargeRate", "cashEnabled", "cashInstructions", "cashCollectionPoint", "cashRoomCollectionPoint", "cashRestaurantCollectionPoint", "cbeTransferEnabled", "cbeAccountHolder", "cbeBankName", "cbeAccountNumber", "cbeBranch", "cbeInstructions", ...kitchenTimingKeys];
  const update = Object.fromEntries(Object.entries(data || {}).filter(([key]) => allowed.includes(key)));
  for (const key of ["taxRate", "serviceChargeRate"]) {
    if (update[key] !== undefined && (!Number.isFinite(Number(update[key])) || Number(update[key]) < 0 || Number(update[key]) > 100)) {
      const error = new Error(`${key} must be between 0 and 100.`); error.statusCode = 400; throw error;
    }
  }
  for (const key of kitchenTimingKeys) {
    if (update[key] !== undefined && (!Number.isInteger(Number(update[key])) || Number(update[key]) < 1 || Number(update[key]) > 1440)) {
      const error = new Error(`${key} must be a whole number of minutes between 1 and 1440.`); error.statusCode = 400; throw error;
    }
  }
  for (const key of ["taxRate", "serviceChargeRate", ...kitchenTimingKeys]) if (update[key] !== undefined) update[key] = Number(update[key]);
  const settings = await OperationalSettings.findOneAndUpdate({}, { $set: { ...update, updatedBy: actor.id } }, { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true });
  await recordAuditEvent({ actor: actor.id, actorRole: actor.roleRef?.name || actor.role, action: "OPERATIONAL_SETTINGS_UPDATED", resourceType: "OperationalSettings", resourceId: settings._id, requestId, details: { fields: Object.keys(update) } });
  return settings;
};

export const getPublicPricingSettings = async () => {
  const settings = await OperationalSettings.findOne().select("currency taxRate serviceChargeRate cashEnabled cashInstructions cashCollectionPoint cashRoomCollectionPoint cashRestaurantCollectionPoint cbeTransferEnabled cbeAccountHolder cbeBankName cbeAccountNumber cbeBranch cbeInstructions").lean();
  const fallbackPoint = settings?.cashCollectionPoint || "Hotel reception";
  return { currency: settings?.currency || "ETB", taxRate: Number(settings?.taxRate) || 0, serviceChargeRate: Number(settings?.serviceChargeRate) || 0, cashEnabled: settings?.cashEnabled !== false, cashInstructions: settings?.cashInstructions || "Pay at the hotel reception or restaurant cashier.", cashCollectionPoint: fallbackPoint, cashRoomCollectionPoint: settings?.cashRoomCollectionPoint || fallbackPoint, cashRestaurantCollectionPoint: settings?.cashRestaurantCollectionPoint || "Restaurant cashier", cbeTransferEnabled: settings?.cbeTransferEnabled === true && Boolean(settings?.cbeAccountNumber), cbe: settings?.cbeTransferEnabled === true && settings?.cbeAccountNumber ? { accountHolder: settings.cbeAccountHolder, bankName: settings.cbeBankName, accountNumber: settings.cbeAccountNumber, branch: settings.cbeBranch, instructions: settings.cbeInstructions } : null };
};
