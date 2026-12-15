import { getOperationalSettings, updateOperationalSettings, getPublicPricingSettings } from "../services/operationalSettings.service.js";
export const get = async (req, res, next) => { try { return res.json({ success: true, data: await getOperationalSettings({ actor: req.user }) }); } catch (error) { return next(error); } };
export const update = async (req, res, next) => { try { return res.json({ success: true, data: await updateOperationalSettings({ actor: req.user, data: req.body, requestId: req.id }) }); } catch (error) { return next(error); } };
export const publicPricing = async (req, res, next) => { try { return res.json({ success: true, data: await getPublicPricingSettings() }); } catch (error) { return next(error); } };
