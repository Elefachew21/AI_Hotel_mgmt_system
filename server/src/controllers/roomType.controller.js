import * as service from "../services/roomType.service.js";

const execute = (key, work) => async (req, res, next) => { try { const value = await work(req); return res.json({ success: true, data: { [key]: value } }); } catch (error) { return next(error); } };
export const listRoomTypes = execute("roomTypes", (req) => service.listRoomTypes(req.query));
export const listPublicRoomTypes = execute("roomTypes", () => service.listPublicRoomTypes());
export const getRoomType = execute("roomType", (req) => service.getRoomType(req.params.id));
export const createRoomType = async (req, res, next) => { try { const roomType = await service.createRoomType(req.body, { actorId: req.user.id, file: req.roomTypeFile || null }); return res.status(201).json({ success: true, message: "Room type created successfully.", data: { roomType } }); } catch (error) { return next(error); } };
export const updateRoomType = execute("roomType", (req) => service.updateRoomType(req.params.id, req.body));
export const updateRoomTypeStatus = execute("roomType", (req) => service.updateRoomTypeStatus(req.params.id, req.body.isActive));
export const uploadImage = async (req, res, next) => { try { const roomType = await service.addRoomTypeImage({ roomTypeId: req.params.id, actorId: req.user.id, file: req.roomTypeFile }); return res.status(201).json({ success: true, data: { roomType } }); } catch (error) { return next(error); } };
export const removeImage = async (req, res, next) => { try { const roomType = await service.removeRoomTypeImage({ roomTypeId: req.params.id, assetId: req.params.assetId }); return res.json({ success: true, data: { roomType } }); } catch (error) { return next(error); } };
export const image = async (req, res, next) => { try { const result = await service.readRoomTypeImage({ roomTypeId: req.params.id, assetId: req.params.assetId, variant: req.params.variant, publicOnly: false }); return res.type(result.variant.mimeType).send(result.buffer); } catch (error) { return next(error); } };
export const publicImage = async (req, res, next) => { try { const result = await service.readRoomTypeImage({ roomTypeId: req.params.id, assetId: req.params.assetId, variant: req.params.variant, publicOnly: true }); return res.type(result.variant.mimeType).send(result.buffer); } catch (error) { return next(error); } };
export const listBedTypes = execute("bedTypes", (req) => service.listBedTypes(req.query));
export const getBedType = execute("bedType", (req) => service.getBedType(req.params.id));
export const createBedType = async (req, res, next) => { try { const bedType = await service.createBedType(req.body); return res.status(201).json({ success: true, message: "Bed type created successfully.", data: { bedType } }); } catch (error) { return next(error); } };
export const updateBedType = execute("bedType", (req) => service.updateBedType(req.params.id, req.body));
export const updateBedTypeStatus = execute("bedType", (req) => service.updateBedTypeStatus(req.params.id, req.body.isActive));
