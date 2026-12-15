const allowedProviders = new Set(["local", "cloudinary"]);

export const getMediaConfig = () => {
  const provider = (process.env.MEDIA_PROVIDER || "cloudinary").toLowerCase();
  if (!allowedProviders.has(provider)) throw Object.assign(new Error("MEDIA_PROVIDER must be either local or cloudinary"), { statusCode: 500 });
  if (provider === "cloudinary") {
    for (const name of ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
      if (!process.env[name]) throw Object.assign(new Error(`Missing required media configuration: ${name}`), { statusCode: 500 });
    }
  }
  return { provider: provider.toUpperCase(), cloudinaryFolder: process.env.CLOUDINARY_FOLDER || "getheva/media" };
};
