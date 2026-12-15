import { getMediaConfig } from "./media.config.js";
import { localProvider } from "./providers/local.provider.js";
import { cloudinaryProvider } from "./providers/cloudinary.provider.js";

export const getMediaProvider = () => {
  const config = getMediaConfig();
  return { name: config.provider, provider: config.provider === "CLOUDINARY" ? cloudinaryProvider : localProvider };
};

export const getProviderByName = (name) => {
  if (name === "CLOUDINARY") return cloudinaryProvider;
  if (name === "LOCAL") return localProvider;
  throw Object.assign(new Error("Unsupported media provider"), { statusCode: 500 });
};
