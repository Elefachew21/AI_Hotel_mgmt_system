import multer from "multer";
import { createMaintenanceSchema } from "../utils/validation/maintenance.validation.js";
import { localProvider } from "../media/providers/local.provider.js";
import { validateImageBuffer } from "../media/media.validation.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 5, fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!/^image\/(jpeg|png|gif|webp)$/i.test(file.mimetype)) {
      const error = new Error("Only JPEG, PNG, GIF, and WEBP photos are accepted");
      error.statusCode = 400;
      return cb(error);
    }
    return cb(null, true);
  },
});

export const maintenanceStoragePath = (storageKey) => {
  try { return localProvider.storagePath(storageKey); } catch (_error) { return null; }
};

export const cleanupUnreferencedMaintenancePhotos = async () => undefined;
export const cleanupUnreferencedPhotos = cleanupUnreferencedMaintenancePhotos;

export const parseMaintenancePhotos = (req, res, next) => upload.array("photos", 5)(req, res, (parseError) => {
  if (parseError) { parseError.statusCode = 400; return next(parseError); }
  try {
    req.maintenancePhotos = [];
    req.maintenanceFiles = [];
    for (const file of req.files || []) {
      const { contentHash, extension } = validateImageBuffer({ buffer: file.buffer, mimeType: file.mimetype, size: file.size });
      const storageKey = `${contentHash}.${extension}`;
      req.maintenanceFiles.push({ buffer: file.buffer, mimeType: file.mimetype, fileSize: file.size });
      req.maintenancePhotos.push({ storageKey, mimeType: file.mimetype, size: file.size, contentHash });
    }
    return next();
  } catch (error) { return next(error); }
});

export const validateMaintenanceCreate = (req, res, next) => {
  const { error, value } = createMaintenanceSchema.validate(req.body, { abortEarly: false, stripUnknown: true });
  if (error) return res.status(400).json({ success: false, message: "Validation fail", errors: error.details.map((detail) => detail.message) });
  req.body = value;
  return next();
};
