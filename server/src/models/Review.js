import mongoose from "mongoose";

const reviewSchema = new mongoose.Schema({
  targetType: { type: String, enum: ["HOTEL", "RESTAURANT"], default: "HOTEL", index: true },
  reservation: { type: mongoose.Schema.Types.ObjectId, ref: "Reservation", default: null },
  restaurantOrder: { type: mongoose.Schema.Types.ObjectId, ref: "FoodOrder", default: null },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", default: null, index: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, required: true, trim: true, minlength: 10, maxlength: 2000 },
  foodQuality: { type: Number, min: 1, max: 5, default: null },
  cleanliness: { type: Number, min: 1, max: 5, default: null },
  roomExperience: { type: Number, min: 1, max: 5, default: null },
  service: { type: Number, min: 1, max: 5, default: null },
  experience: { type: Number, min: 1, max: 5, default: null },
  status: { type: String, enum: ["PENDING", "APPROVED", "REJECTED", "HIDDEN"], default: "PENDING", index: true },
  moderationReason: { type: String, trim: true, maxlength: 500, default: null },
  moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  moderatedAt: { type: Date, default: null },
}, { timestamps: true });

reviewSchema.index({ targetType: 1, reservation: 1 }, { unique: true, name: "hotelReservation_1", partialFilterExpression: { targetType: "HOTEL", reservation: { $type: "objectId" } } });
reviewSchema.index({ targetType: 1, restaurantOrder: 1 }, { unique: true, name: "restaurantOrder_1", partialFilterExpression: { targetType: "RESTAURANT", restaurantOrder: { $type: "objectId" } } });

export default mongoose.model("Review", reviewSchema);
