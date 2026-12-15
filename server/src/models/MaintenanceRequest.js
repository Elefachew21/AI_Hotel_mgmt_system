import mongoose from "mongoose";

const maintenanceRequestSchema = new mongoose.Schema(
  {
    requestNumber: { type: String, required: true, unique: true, trim: true },
    locationType: { type: String, enum: ["ROOM", "RESTAURANT", "KITCHEN", "RECEPTION", "LOBBY", "FACILITY", "OFFICE", "EQUIPMENT", "OTHER"], default: "ROOM", index: true },
    locationName: { type: String, trim: true, maxlength: 200, default: null },
    room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null, index: true },
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    category: { type: String, required: true, enum: ["ELECTRICAL", "PLUMBING", "HVAC", "TELEVISION", "FURNITURE", "APPLIANCE", "STRUCTURAL", "INTERNET", "OTHER"] },
    severity: { type: String, required: true, enum: ["MINOR", "MAJOR", "CRITICAL"] },
    description: { type: String, trim: true, maxlength: 2000, default: null },
    photos: [{ mediaAsset: { type: mongoose.Schema.Types.ObjectId, ref: "MediaAsset", default: null }, storageKey: { type: String, required: true }, mimeType: String, size: Number, contentHash: String }],
    status: { type: String, required: true, enum: ["REPORTED", "ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"], default: "REPORTED", index: true },
    requiresManagementReview: { type: Boolean, default: false, index: true },
    managementDecision: { type: String, enum: ["KEEP_AVAILABLE", "TAKE_OUT_OF_SERVICE"], default: null },
    managementDecisionBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    managementDecisionAt: { type: Date, default: null },
    managementDecisionReason: { type: String, trim: true, maxlength: 500, default: null },
    previousRoomStatus: { type: String, default: null },
    startedAt: { type: Date, default: null },
    startedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    completedAt: { type: Date, default: null },
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    resolutionNotes: { type: String, trim: true, maxlength: 2000, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

// Room.maintenanceRequest is the database-enforced single active owner. This
// index supports active-request lookup while completed history remains valid.
maintenanceRequestSchema.index({ room: 1, status: 1 });
maintenanceRequestSchema.index({ locationType: 1, status: 1 });
maintenanceRequestSchema.index({ locationName: 1, status: 1 });
maintenanceRequestSchema.index({ assignedTo: 1, status: 1 });
maintenanceRequestSchema.index({ severity: 1, requiresManagementReview: 1 });

export default mongoose.model("MaintenanceRequest", maintenanceRequestSchema);
