import "dotenv/config";
import mongoose from "mongoose";
import connectDatabase from "../config/database.js";
import User from "../models/User.js";
import Role from "../models/Role.js";

try {
  await connectDatabase();
  const users = await User.find({ $or: [{ roleRef: null }, { roleRef: { $exists: false } }] }).select("_id role");
  for (const user of users) {
    const role = await Role.findOne({ name: user.role?.trim().toUpperCase(), isActive: true }).select("_id");
    if (!role) throw new Error(`No active role exists for user ${user._id} (${user.role})`);
    await User.updateOne({ _id: user._id, $or: [{ roleRef: null }, { roleRef: { $exists: false } }] }, { $set: { roleRef: role._id } });
  }
  console.log(`Migrated ${users.length} user role references.`);
} finally { await mongoose.disconnect(); }
