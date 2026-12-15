import * as service from "../services/content.service.js";

export const list = async (req, res, next) => { try { return res.json({ success: true, data: { items: await service.listContent(req.params.resource) } }); } catch (error) { return next(error); } };
export const create = async (req, res, next) => { try { return res.status(201).json({ success: true, data: { item: await service.createContent(req.params.resource, req.body, { actorId: req.user.id, file: req.contentFile }) } }); } catch (error) { return next(error); } };
export const update = async (req, res, next) => { try { return res.json({ success: true, data: { item: await service.updateContent(req.params.resource, req.params.id, req.body, { actorId: req.user.id, file: req.contentFile }) } }); } catch (error) { return next(error); } };
export const remove = async (req, res, next) => { try { return res.json({ success: true, data: await service.deleteContent(req.params.resource, req.params.id) }); } catch (error) { return next(error); } };
export const publicList = async (req, res, next) => { try { return res.json({ success: true, data: { items: await service.listContent(req.params.resource, { publicOnly: true }) } }); } catch (error) { return next(error); } };
export const image = async (req, res, next) => { try { const result = await service.readContentImage(req.params.resource, req.params.id, req.params.assetId, req.params.variant, true); return res.redirect(result.redirectUrl); } catch (error) { return next(error); } };
