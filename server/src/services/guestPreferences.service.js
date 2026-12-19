import User from "../models/User.js";

const error = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

const selectPreferences = (user) => ({
  language: user.guestPreferences?.language || "en",
  emailNotifications: user.guestPreferences?.emailNotifications !== false,
});

export const getGuestPreferences = async ({ userId } = {}) => {
  const user = await User.findOne({ _id: userId, role: "GUEST", status: "ACTIVE" }).select("guestPreferences").lean();
  if (!user) throw error("Guest account not found", 404);
  return selectPreferences(user);
};

export const updateGuestPreferences = async ({ userId, data } = {}) => {
  const user = await User.findOneAndUpdate(
    { _id: userId, role: "GUEST", status: "ACTIVE" },
    { $set: Object.fromEntries(Object.entries(data).map(([key, value]) => [`guestPreferences.${key}`, value])) },
    { new: true, runValidators: true, projection: "guestPreferences" },
  ).lean();
  if (!user) throw error("Guest account not found", 404);
  return selectPreferences(user);
};
