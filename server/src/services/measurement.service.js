const MASS = new Set(["G", "KG"]);
const VOLUME = new Set(["ML", "LITER", "TEASPOON", "TABLESPOON", "CUP"]);
const COUNT = new Set(["PIECE", "DOZEN"]);
const PACKAGING = new Set(["UNIT", "PACK", "BOX"]);
const FACTORS = { G: 1, KG: 1000, ML: 1, LITER: 1000, TEASPOON: 4.92892, TABLESPOON: 14.7868, CUP: 236.588, PIECE: 1, DOZEN: 12 };
export const SUPPORTED_MEASUREMENT_UNITS = ["G", "KG", "ML", "LITER", "PIECE", "DOZEN", "SLICE", "TEASPOON", "TABLESPOON", "CUP", "UNIT", "PACK", "BOX"];
const error = (message) => Object.assign(new Error(message), { statusCode: 400 });
export const isConvertible = (fromUnit, toUnit, densityGramsPerMl = null) => {
  if (fromUnit === toUnit) return true;
  if (MASS.has(fromUnit) && MASS.has(toUnit)) return true;
  if (VOLUME.has(fromUnit) && VOLUME.has(toUnit)) return true;
  if (COUNT.has(fromUnit) && COUNT.has(toUnit)) return true;
  if (PACKAGING.has(fromUnit) && PACKAGING.has(toUnit)) return fromUnit === toUnit;
  return Boolean(densityGramsPerMl > 0 && ((MASS.has(fromUnit) && VOLUME.has(toUnit)) || (VOLUME.has(fromUnit) && MASS.has(toUnit))));
};
export const convertMeasurement = (quantity, fromUnit, toUnit, densityGramsPerMl = null) => {
  if (fromUnit === toUnit) return Number(quantity);
  if (!isConvertible(fromUnit, toUnit, densityGramsPerMl)) throw error(`A reliable conversion from ${fromUnit} to ${toUnit} is not configured`);
  if (MASS.has(fromUnit) && MASS.has(toUnit)) return Number(quantity) * FACTORS[fromUnit] / FACTORS[toUnit];
  if (VOLUME.has(fromUnit) && VOLUME.has(toUnit)) return Number(quantity) * FACTORS[fromUnit] / FACTORS[toUnit];
  if (COUNT.has(fromUnit) && COUNT.has(toUnit)) return Number(quantity) * FACTORS[fromUnit] / FACTORS[toUnit];
  if (MASS.has(fromUnit)) return Number(quantity) * FACTORS[fromUnit] / densityGramsPerMl / FACTORS[toUnit];
  return Number(quantity) * FACTORS[fromUnit] * densityGramsPerMl / FACTORS[toUnit];
};
export const compatibleUnits = (nativeUnit, densityGramsPerMl = null) => SUPPORTED_MEASUREMENT_UNITS.filter((unit) => isConvertible(unit, nativeUnit, densityGramsPerMl));
