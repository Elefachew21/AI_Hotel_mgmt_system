import multer from "multer";
import { validateImageBuffer } from "../media/media.validation.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype.toLowerCase())) return callback(Object.assign(new Error("Only JPEG, PNG, and WEBP images are accepted"), { statusCode: 400 }));
    return callback(null, true);
  },
});

export const parseRoomTypeImage = (req, res, next) => upload.single("image")(req, res, (parseError) => {
  if (parseError) { parseError.statusCode = 400; return next(parseError); }
  if (!req.file) return next(Object.assign(new Error("An image is required"), { statusCode: 400 }));
  try {
    validateImageBuffer({ buffer: req.file.buffer, mimeType: req.file.mimetype, size: req.file.size });
    req.roomTypeFile = { buffer: req.file.buffer, mimeType: req.file.mimetype, fileSize: req.file.size };
    return next();
  } catch (error) { return next(error); }
});
