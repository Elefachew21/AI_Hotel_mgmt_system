import mongoose from "mongoose";
import Room from "../models/Room.js";
import HousekeepingTask from "../models/HousekeepingTask.js";
import User from "../models/User.js";
import { emitHousekeepingTaskAssigned } from "../realtime/housekeeping.events.js";
import { hasActivePermission } from "./permission.service.js";
import MediaReference from "../models/MediaReference.js";
import { persistImageForOwner, deleteMediaAsset } from "../media/media.service.js";
import { readMediaAsset } from "../media/delivery/media.delivery.service.js";
import { getProviderByName } from "../media/media.provider.registry.js";
import RoomType from "../models/RoomType.js";
import { resolveActiveRoomType } from "./roomType.service.js";

const roomImageFilter = { ownerType: "Room", purpose: "ROOM_IMAGE" };
const roomError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const roomTypeProjection = "name code description maxOccupancy bedConfiguration roomSize amenities basePrice currency isActive";
const populateRoomType = (query) => query
    .populate({ path: "roomTypeRef", select: roomTypeProjection, populate: { path: "bedConfiguration.bedType", select: "name code description isActive" } })
    .populate("assignedHousekeeper", "firstName lastName email role status");

const applyRoomTypeDefaults = async (data, session = null) => {
    const normalized = { ...data };
    if (!normalized.roomTypeRef) return normalized;
    const roomType = await resolveActiveRoomType(normalized.roomTypeRef, session);
    normalized.roomType = normalized.roomType || roomType.name;
    normalized.capacity = normalized.capacity ?? roomType.maxOccupancy;
    normalized.pricePerNight = normalized.pricePerNight ?? roomType.basePrice;
    return normalized;
};

const withRoomImages = async (rooms) => {
    const list = Array.isArray(rooms) ? rooms : [rooms];
    const ids = list.map((room) => room?._id).filter(Boolean);
    const references = await MediaReference.find({ ...roomImageFilter, ownerId: { $in: ids } })
        .populate("mediaAsset", "_id processingStatus variants mimeType")
        .sort({ createdAt: 1 })
        .lean();
    const grouped = new Map();
    for (const reference of references) {
        if (reference.mediaAsset?.processingStatus !== "STORED") continue;
        const key = reference.ownerId.toString();
        const images = grouped.get(key) || [];
        images.push({
            assetId: reference.mediaAsset._id,
            variants: ["ORIGINAL", "DISPLAY", "THUMBNAIL"].map((purpose) => ({
                purpose,
                url: `/api/rooms/${reference.ownerId}/images/${reference.mediaAsset._id}/${purpose}`,
            })),
        });
        grouped.set(key, images);
    }
    return list.map((room) => ({ ...room, images: grouped.get(room._id.toString()) || [] }));
};

const cleanupUploaded = async (uploaded) => {
    for (const entry of uploaded) {
        const provider = getProviderByName(entry.provider);
        for (const object of entry.objects || []) await provider.delete(object).catch(() => undefined);
    }
};

const persistRoomImages = async ({ files, roomId, actorId, session = null }) => {
    const uploaded = [];
    for (const file of files || []) {
        const result = await persistImageForOwner({ ...file, createdBy: actorId, ownerType: "Room", ownerId: roomId, purpose: "ROOM_IMAGE", session });
        if (result.physicalCreated) uploaded.push({ provider: result.asset.provider, objects: result.physicalObjects });
    }
    return uploaded;
};
const createRoom = async (data, { actorId = null, files = [] } = {}) => {
    const normalizedData = await applyRoomTypeDefaults(data);
    const existingRoom = await Room.findOne({
        roomNumber: normalizedData.roomNumber
    });
    if (existingRoom) {
        const error = new Error("Room already exists");
        error.statusCode = 409;
        throw error;
    }

    if (!files.length) {
        try {
            const created = await Room.create(normalizedData);
            return populateRoomType(Room.findById(created._id));
        } catch (caught) {
            if (caught.code === 11000) throw roomError("A room with this room number already exists.", 409);
            throw caught;
        }
    }
    if (!actorId) throw roomError("Authenticated actor is required for room image upload", 401);
    const session = await Room.startSession();
    const uploaded = [];
    try {
        let created;
        await session.withTransaction(async () => {
            [created] = await Room.create([normalizedData], { session });
            uploaded.push(...await persistRoomImages({ files, roomId: created._id, actorId, session }));
        });
        const populated = await populateRoomType(Room.findById(created._id));
        return (await withRoomImages(populated.toObject()))[0];
    } catch (error) {
        await cleanupUploaded(uploaded);
        if (error.code === 11000) throw roomError("A room with this room number already exists.", 409);
        throw error;
    } finally {
        await session.endSession();
    }
}
const getRooms = async ({ page = 1, limit = 25, search = "", roomTypeId = "", status = "", minPrice = "", maxPrice = "", bedTypeId = "", floor = "" } = {}) => {
    const currentPage = Math.max(1, Number.parseInt(page, 10) || 1);
    const pageSize = Math.min(Math.max(Number.parseInt(limit, 10) || 25, 1), 100);
    const normalizedSearch = typeof search === "string" ? search.trim().slice(0, 100) : "";
    const normalizedStatus = typeof status === "string" ? status.trim().toUpperCase() : "";
    const filters = {};
    const andFilters = [];

    if (normalizedSearch) {
        const expression = escapeRegex(normalizedSearch);
        const matchingRoomTypes = await RoomType.find({
            $or: [
                { name: { $regex: expression, $options: "i" } },
                { code: { $regex: expression, $options: "i" } },
            ],
        }).select("_id").lean();
        andFilters.push({ $or: [
            { roomNumber: { $regex: expression, $options: "i" } },
            { roomType: { $regex: expression, $options: "i" } },
            ...(matchingRoomTypes.length ? [{ roomTypeRef: { $in: matchingRoomTypes.map((type) => type._id) } }] : []),
        ] });
    }

    if (roomTypeId) {
        if (!mongoose.isValidObjectId(roomTypeId)) throw roomError("Room type filter is invalid.", 400);
        andFilters.push({ roomTypeRef: roomTypeId });
    }
    if (normalizedStatus) andFilters.push({ status: normalizedStatus });
    if (bedTypeId) {
        if (!mongoose.isValidObjectId(bedTypeId)) throw roomError("Bed type filter is invalid.", 400);
        const matchingRoomTypes = await RoomType.find({ "bedConfiguration.bedType": bedTypeId }).select("_id").lean();
        andFilters.push({ roomTypeRef: { $in: matchingRoomTypes.map((type) => type._id) } });
    }
    if (floor !== "") {
        const normalizedFloor = Number(floor);
        if (!Number.isInteger(normalizedFloor) || normalizedFloor < 0) throw roomError("Floor filter is invalid.", 400);
        andFilters.push({ floor: normalizedFloor });
    }
    if (minPrice !== "" || maxPrice !== "") {
        const priceFilter = {};
        if (minPrice !== "") {
            const value = Number(minPrice);
            if (!Number.isFinite(value) || value < 0) throw roomError("Minimum price filter is invalid.", 400);
            priceFilter.$gte = value;
        }
        if (maxPrice !== "") {
            const value = Number(maxPrice);
            if (!Number.isFinite(value) || value < 0) throw roomError("Maximum price filter is invalid.", 400);
            priceFilter.$lte = value;
        }
        if (priceFilter.$gte !== undefined && priceFilter.$lte !== undefined && priceFilter.$gte > priceFilter.$lte) {
            throw roomError("Minimum price cannot be greater than maximum price.", 400);
        }
        andFilters.push({ pricePerNight: priceFilter });
    }
    if (andFilters.length) filters.$and = andFilters;

    const skip = (currentPage - 1) * pageSize;
    const [rooms, totalRooms] = await Promise.all([
        populateRoomType(Room.find(filters)).sort({ roomNumber: 1, _id: 1 }).skip(skip).limit(pageSize).lean(),
        Room.countDocuments(filters),
    ]);
    const hydratedRooms = await withRoomImages(rooms);
    return {
        rooms: hydratedRooms,
        pagination: {
            totalRooms,
            currentPage,
            pageSize,
            totalPages: Math.ceil(totalRooms / pageSize),
            hasNextPage: currentPage * pageSize < totalRooms,
            hasPreviousPage: currentPage > 1,
        },
    };
}
const getRoomsByID = async (roomId) => {
    const room = await populateRoomType(Room.findById(roomId)).lean();
    return room ? (await withRoomImages(room))[0] : null;
}
const updateRoom = async (roomId, data) => {
    const existing = await Room.findById(roomId);
    if (!existing) return null;
    const normalizedData = await applyRoomTypeDefaults({ ...data }, null);
    if (data.roomTypeRef === null) normalizedData.roomTypeRef = null;
    if (Object.prototype.hasOwnProperty.call(data, "roomType") && !Object.prototype.hasOwnProperty.call(data, "roomTypeRef")) normalizedData.roomTypeRef = null;
    try {
        const room = await Room.findByIdAndUpdate(roomId, normalizedData, { new: true, runValidators: true });
        return room ? populateRoomType(Room.findById(room._id)) : null;
    } catch (caught) {
        if (caught.code === 11000) throw roomError("A room with this room number already exists.", 409);
        throw caught;
    }

}
const updateRoomStatus = async (roomId, status) => {
    const room = await Room.findByIdAndUpdate(
        roomId,
        { status },
        {
            new: true,
            runValidators:true
        }
    );
    return room ? populateRoomType(Room.findById(room._id)) : null;
}



const assignHousekeeper = async (roomId, housekeeperId) => {
    const session = await Room.startSession();


    try {
            let assignedTaskId = null;
            let updatedRoom;
        await session.withTransaction(async () => {
            const room = await Room.findById(roomId).session(session);

            if (!room) {
                const error = new Error("Room not found");
                error.statusCode = 404;
                throw error;
            }

            // Allow management to remove the room assignment.
            if (housekeeperId === null) {
                room.assignedHousekeeper = null;
                await room.save({ session });

                updatedRoom = room;
                return;
            }

            const housekeeper = await User.findOne({
                _id: housekeeperId,
                status: "ACTIVE"
            }).populate({
                path: "roleRef",
                select: "name isActive permissions",
                populate: { path: "permissions", select: "key isActive" },
            }).session(session);

            if (!housekeeper || !hasActivePermission(housekeeper, "housekeeping:start") || !hasActivePermission(housekeeper, "housekeeping:complete")) {
                const error = new Error("Active housekeeper not found");
                error.statusCode = 404;
                throw error;
            }

            // Update the room's default housekeeper.
            room.assignedHousekeeper = housekeeper._id;
            await room.save({ session });

            // Also assign the latest eligible existing task,
            // if one is waiting for a housekeeper.
            const pendingTask = await HousekeepingTask.findOne({
                room: room._id,
                status: "PENDING",
                assignedStaff: null
            })
                .sort({ createdAt: -1 })
                .session(session);

            if (pendingTask) {
                pendingTask.assignedStaff = housekeeper._id;
                await pendingTask.save({ session });
                assignedTaskId = pendingTask._id;
            }

            updatedRoom = room;
        }); 
        if (assignedTaskId) {
            const assignedTask = await HousekeepingTask.findById(
                assignedTaskId)
                .populate("room", "roomNumber");
            if (assignedTask) {
                emitHousekeepingTaskAssigned(assignedTask);
            }
        }
 
        return updatedRoom;
    } finally {
        await session.endSession();
    }
};

const addRoomImages = async ({ roomId, actorId, files }) => {
    const room = await Room.findById(roomId).select("_id");
    if (!room) throw roomError("Room not found", 404);
    if (!actorId) throw roomError("Authenticated actor is required for room image upload", 401);
    const existingCount = await MediaReference.countDocuments({ ...roomImageFilter, ownerId: room._id });
    if (existingCount + files.length > 10) throw roomError("A room may have at most 10 images", 400);
    const uploaded = [];
    try {
        uploaded.push(...await persistRoomImages({ files, roomId: room._id, actorId }));
    } catch (error) {
        await cleanupUploaded(uploaded);
        throw error;
    }
    return (await withRoomImages(room.toObject()))[0];
};

const removeRoomImage = async ({ roomId, assetId }) => {
    const reference = await MediaReference.findOne({ ...roomImageFilter, ownerId: roomId, mediaAsset: assetId }).populate("mediaAsset");
    if (!reference) throw roomError("Room image not found", 404);
    await MediaReference.deleteOne({ _id: reference._id });
    await deleteMediaAsset(reference.mediaAsset._id);
    return withRoomImages((await Room.findById(roomId).lean()));
};

const readRoomImage = async ({ roomId, assetId, variant = "ORIGINAL" }) => {
    const room = await Room.findById(roomId).select("_id");
    if (!room) throw roomError("Room not found", 404);
    const reference = await MediaReference.findOne({ ...roomImageFilter, ownerId: room._id, mediaAsset: assetId });
    if (!reference) throw roomError("Room image not found", 404);
    return readMediaAsset(reference.mediaAsset, variant);
};

export { createRoom, getRooms, updateRoom, updateRoomStatus, getRoomsByID, assignHousekeeper, addRoomImages, removeRoomImage, readRoomImage };
