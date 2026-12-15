import mongoose from "mongoose";
const schema = new mongoose.Schema({ invoiceNumber: { type: String, unique: true, index: true }, groupReservation: { type: mongoose.Schema.Types.ObjectId, ref: "GroupReservation", required: true, index: true }, masterFolio: { type: mongoose.Schema.Types.ObjectId, ref: "Folio", required: true }, snapshot: { type: mongoose.Schema.Types.Mixed, required: true }, issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true } }, { timestamps: true });
export default mongoose.model("GroupInvoice", schema);
