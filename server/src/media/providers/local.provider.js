import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isSafeStorageKey } from "../media.validation.js";

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../");
const storageRoot = () => path.resolve(serverRoot, process.env.MEDIA_STORAGE_ROOT || "storage/maintenance");
const safePath = (storageKey) => {
  if (!isSafeStorageKey(storageKey)) { const error = new Error("Invalid media storage key"); error.statusCode = 400; throw error; }
  const root = storageRoot();
  const resolved = path.resolve(root, path.basename(storageKey));
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) { const error = new Error("Invalid media storage key"); error.statusCode = 400; throw error; }
  return resolved;
};

// Relative MEDIA_STORAGE_ROOT values resolve from the server project root,
// not process.cwd(), so all supported launch directories use the same storage.

export const localProvider = {
  async upload({ buffer, storageKey }) {
    const filePath = safePath(storageKey);
    await fs.mkdir(storageRoot(), { recursive: true });
    let created = true;
    try { await fs.writeFile(filePath, buffer, { flag: "wx" }); } catch (error) { if (error.code !== "EEXIST") throw error; created = false; }
    return { provider: "LOCAL", providerAssetId: storageKey, storageKey, created };
  },
  async read({ storageKey }) {
    try { return await fs.readFile(safePath(storageKey)); }
    catch (error) { if (error.code === "ENOENT") { const missing = new Error("Media file not found"); missing.statusCode = 404; throw missing; } throw error; }
  },
  async delete({ storageKey }) {
    try { await fs.rm(safePath(storageKey), { force: true }); } catch (error) { if (error.code !== "ENOENT") throw error; }
  },
  async getMetadata({ storageKey }) {
    try { return await fs.stat(safePath(storageKey)); }
    catch (error) { if (error.code === "ENOENT") { const missing = new Error("Media file not found"); missing.statusCode = 404; throw missing; } throw error; }
  },
  storagePath(storageKey) { return safePath(storageKey); },
};
