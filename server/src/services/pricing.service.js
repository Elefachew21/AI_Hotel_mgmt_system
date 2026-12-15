import OperationalSettings from "../models/OperationalSettings.js";

export const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
export const calculateCharges = (baseAmount, settings = {}) => {
  const base = roundMoney(baseAmount);
  const serviceChargeRate = Number(settings.serviceChargeRate) || 0;
  const taxRate = Number(settings.taxRate) || 0;
  const serviceChargeAmount = roundMoney(base * serviceChargeRate / 100);
  // OperationalSettings does not define whether service charge is taxable;
  // preserve the least-assumptive legacy interpretation: tax applies to the
  // product/room base and the service charge is added separately.
  const taxAmount = roundMoney(base * taxRate / 100);
  return { baseAmount: base, serviceChargeRate, serviceChargeAmount, taxRate, taxAmount, totalAmount: roundMoney(base + serviceChargeAmount + taxAmount), currency: settings.currency || "ETB" };
};
export const getPricingSettings = async (session = null) => {
  let query = OperationalSettings.findOne(); if (session) query = query.session(session);
  const settings = await query.lean(); return settings || { currency: "ETB", taxRate: 0, serviceChargeRate: 0 };
};
export const getPublicPricing = async () => { const settings = await getPricingSettings(); return { currency: settings.currency || "ETB", taxRate: Number(settings.taxRate) || 0, serviceChargeRate: Number(settings.serviceChargeRate) || 0 }; };
