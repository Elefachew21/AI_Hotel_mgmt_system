import multer from "multer";
import { validateImageBuffer } from "../media/media.validation.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 5, fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (!/^image\/(jpeg|png|gif|webp)$/i.test(file.mimetype)) {
      return callback(Object.assign(new Error("Only JPEG, PNG, GIF, and WEBP images are accepted"), { statusCode: 400 }));
    }
    return callback(null, true);
  },
});

export const parseRoomImages = (req, res, next) => upload.array("images", 5)(req, res, (parseError) => {
  if (parseError) { parseError.statusCode = 400; return next(parseError); }
  try {
    req.roomFiles = (req.files || []).map((file) => {
      validateImageBuffer({ buffer: file.buffer, mimeType: file.mimetype, size: file.size });
      return { buffer: file.buffer, mimeType: file.mimetype, fileSize: file.size };
    });
    return next();
  } catch (error) { return next(error); }
});
