import multer from "multer";
import { validateImageBuffer } from "../media/media.validation.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (!/^image\/(jpeg|png|gif|webp)$/i.test(file.mimetype)) {
      return callback(Object.assign(new Error("Only JPEG, PNG, GIF, and WEBP images are accepted"), { statusCode: 400 }));
    }
    return callback(null, true);
  },
});

export const parseMenuImage = (req, res, next) => upload.single("image")(req, res, (parseError) => {
  if (parseError) { parseError.statusCode = 400; return next(parseError); }
  try {
    req.menuFile = req.file
      ? (() => {
          const validated = validateImageBuffer({ buffer: req.file.buffer, mimeType: req.file.mimetype, size: req.file.size });
          return { buffer: req.file.buffer, mimeType: req.file.mimetype, fileSize: req.file.size, contentHash: validated.contentHash };
        })()
      : null;
    return next();
  } catch (error) { return next(error); }
});
