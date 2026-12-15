import { createRoom,getRoomsByID, getRooms, updateRoom, updateRoomStatus,assignHousekeeper, addRoomImages, removeRoomImage, readRoomImage } from "../services/room.service.js";
const create = async (req, res, next) => {
    try {
        const room = await createRoom(req.body, { actorId: req.user.id, files: req.roomFiles || [] });
        res.status(201).json({
                    success: true,
                    message: "Room created successfully",
                    data: {
                        room
                    }
        });
    } 
    catch(error) {
        next(error);  
    }
}
const list = async (req, res, next) => {
    try {
        const allowedStatuses = new Set(["AVAILABLE", "OCCUPIED", "RESERVED", "DIRTY", "CLEANING", "OUT_OF_SERVICE"]);
        const query = req.query || {};
        const status = typeof query.status === "string" ? query.status.trim().toUpperCase() : "";
        if (status && !allowedStatuses.has(status)) return res.status(400).json({ success: false, message: "Room status filter is invalid." });
        const result = await getRooms({ ...query, status });
        res.status(200).json({
            success: true,
            data: {
                rooms: result.rooms,
            },
            pagination: result.pagination,
        })
    } catch (error) {
        next(error);
    }

}
const getOne = async (req, res, next) => {
    try {
        const room = await getRoomsByID(req.params.id);
        if (!room) {
            res.status(404).json({
                success: false,
                message:"Room Not Found"
            })
        }
      return  res.status(200).json({
            success: true,
            data: {
                room
            }
        });
    } catch (error) {
        next(error); 
    }
}
const update = async (req, res, next) => {
    try {
        const room = await updateRoom(req.params.id, req.body);
          if (!room) {
            return res.status(404).json({
                success: false,
                message: "Room not found"
            });
        }
        res.status(200).json({
            success: true,
            message: "Room Updated Successfully !!!",
            data: {
                room
            }
        })
    } catch (error) {
        next(error);  
    }
}
const updateStatus = async (req, res, next) => {
    try {
        const room = await updateRoomStatus(req.params.id, req.body.status);
        if(!room){
            return res.status(404).json({
                success: false,
                message:"Room Not Found"
            })

        }
        res.status(200).json({
            success: true,
            message: "Room Status Updated Successfully !!!",
            data: {
                room
            }
        })
    } catch (error) {
        next(error);
    }
}
const assignHousekeeperToRoom = async (req, res, next) => {
    try {
        const room = await assignHousekeeper(
            req.params.id,
            req.body.housekeeperId
        );

        res.status(200).json({
            success: true,
            message: "Housekeeper assignment updated successfully",
            data: {
                room
            }
        });
    } catch (error) {
        next(error);
    }
};

const uploadImages = async (req, res, next) => {
    try {
        const room = await addRoomImages({ roomId: req.params.id, actorId: req.user.id, files: req.roomFiles || [] });
        return res.status(201).json({ success: true, data: { room } });
    } catch (error) { return next(error); }
};

const removeImage = async (req, res, next) => {
    try {
        const result = await removeRoomImage({ roomId: req.params.id, assetId: req.params.assetId });
        return res.status(200).json({ success: true, data: { room: result[0] } });
    } catch (error) { return next(error); }
};

const image = async (req, res, next) => {
    try {
        const result = await readRoomImage({ roomId: req.params.id, assetId: req.params.assetId, variant: req.params.variant || "ORIGINAL" });
        return res.type(result.variant.mimeType).send(result.buffer);
    } catch (error) { return next(error); }
};
export {
    create,
    update,
    updateStatus,
    list,
    getOne,assignHousekeeperToRoom, uploadImages, removeImage, image
}
