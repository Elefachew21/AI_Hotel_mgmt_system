export const imageSchema = {
  url: { type: String, trim: true, default: null }, publicId: { type: String, trim: true, default: null }, format: { type: String, trim: true, default: null }, width: { type: Number, min: 1, default: null }, height: { type: Number, min: 1, default: null },
};
