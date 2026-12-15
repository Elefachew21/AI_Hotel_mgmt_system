import Joi from "joi";

const objectId = Joi.string().hex().length(24);
const locationTypes = ["ROOM", "RESTAURANT", "KITCHEN", "RECEPTION", "LOBBY", "FACILITY", "OFFICE", "EQUIPMENT", "OTHER"];
export const createMaintenanceSchema = Joi.object({
  locationType: Joi.string().valid(...locationTypes).default("ROOM"),
  locationName: Joi.string().trim().max(200).allow("", null),
  room: objectId.allow(null),
  category: Joi.string().valid("ELECTRICAL", "PLUMBING", "HVAC", "TELEVISION", "FURNITURE", "APPLIANCE", "STRUCTURAL", "INTERNET", "OTHER").required(),
  severity: Joi.string().valid("MINOR", "MAJOR", "CRITICAL").required(),
  description: Joi.string().trim().max(2000).allow("", null),
}).custom((value, helpers) => {
  if (value.locationType === "ROOM") {
    if (!value.room) return helpers.error("any.custom", { message: "room is required for ROOM maintenance" });
    return value;
  }
  if (value.room) return helpers.error("any.custom", { message: "room is not allowed for non-room maintenance" });
  if (!value.locationName) return helpers.error("any.custom", { message: "locationName is required for non-room maintenance" });
  return value;
}).messages({ "any.custom": "{{#message}}" });
export const assignMaintenanceSchema = Joi.object({ assignedTo: objectId.required() });
export const completeMaintenanceSchema = Joi.object({ resolutionNotes: Joi.string().trim().max(2000).allow("", null) });
export const decisionMaintenanceSchema = Joi.object({ decision: Joi.string().valid("KEEP_AVAILABLE", "TAKE_OUT_OF_SERVICE").required(), reason: Joi.string().trim().max(500).required() });
