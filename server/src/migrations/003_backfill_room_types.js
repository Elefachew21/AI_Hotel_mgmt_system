import "dotenv/config";
import mongoose from "mongoose";
import { fileURLToPath } from "node:url";
import connectDatabase from "../config/database.js";
import Room from "../models/Room.js";
import RoomType from "../models/RoomType.js";

const toCode = (value) => {
  const code = String(value).trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return code || "ROOM_TYPE";
};

export const migrateRoomTypes = async () => {
  const values = (await Room.distinct("roomType")).filter((value) => typeof value === "string" && value.trim()).sort();
  const report = { discovered: values.length, created: 0, linked: 0, alreadyLinked: 0, ambiguous: [], unmatched: 0 };

  for (const value of values) {
    const rooms = await Room.find({ roomType: value }).select("capacity pricePerNight roomTypeRef").sort({ _id: 1 });
    const existingLink = rooms.find((room) => room.roomTypeRef)?.roomTypeRef;
    const distinctLinks = [...new Set(rooms.filter((room) => room.roomTypeRef).map((room) => String(room.roomTypeRef)))];
    if (distinctLinks.length > 1) report.ambiguous.push({ value, roomTypeRefs: distinctLinks });
    let roomType = existingLink ? await RoomType.findById(existingLink) : await RoomType.findOne({ name: value.trim() });
    if (!roomType) {
      const baseCode = toCode(value);
      let code = baseCode;
      let suffix = 2;
      while (await RoomType.exists({ code })) code = `${baseCode}_${suffix++}`;
      const first = rooms[0];
      roomType = await RoomType.create({
        name: value.trim(),
        code,
        description: "",
        maxOccupancy: Math.max(...rooms.map((room) => room.capacity || 1)),
        bedConfiguration: [],
        amenities: [],
        basePrice: first?.pricePerNight ?? 0,
        currency: "ETB",
        isActive: true,
      });
      report.created += 1;
    }
    const result = await Room.updateMany({ roomType: value, roomTypeRef: null }, { $set: { roomTypeRef: roomType._id } });
    report.linked += result.modifiedCount;
    report.alreadyLinked += rooms.length - result.modifiedCount;
  }
  report.unmatched = await Room.countDocuments({ $or: [{ roomType: { $exists: false } }, { roomType: null }, { roomType: "" }] });
  return report;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await connectDatabase();
    console.log(JSON.stringify(await migrateRoomTypes(), null, 2));
  } finally {
    await mongoose.disconnect();
  }
}
