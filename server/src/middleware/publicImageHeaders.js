export const allowPublicImageEmbedding = (_req, res, next) => {
  // Helmet's global same-origin CORP policy is appropriate for API responses,
  // but these intentionally public image bytes are embedded by the frontend
  // running on a separate development origin/port.
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  return next();
};
