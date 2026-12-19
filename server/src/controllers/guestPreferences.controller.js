import { getGuestPreferences, updateGuestPreferences } from "../services/guestPreferences.service.js";

export const get = async (req, res, next) => {
  try { return res.json({ success: true, data: { preferences: await getGuestPreferences({ userId: req.user.id }) } }); } catch (error) { return next(error); }
};

export const update = async (req, res, next) => {
  try { return res.json({ success: true, message: "Preferences saved successfully", data: { preferences: await updateGuestPreferences({ userId: req.user.id, data: req.body }) } }); } catch (error) { return next(error); }
};
