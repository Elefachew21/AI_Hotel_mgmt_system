import { describe, expect, it } from "vitest";
import MenuItem from "../src/models/MenuItem.js";
import { getPublicMenuItems } from "../src/services/menuItem.service.js";

describe("public restaurant menu projection", () => {
  it("returns only active and available public menu fields", async () => {
    await MenuItem.create([
      { name: "Public dish", description: "Public description", category: "Lunch", price: 120, imageUrl: "internal-value", isActive: true, isAvailable: true },
      { name: "Unavailable dish", description: "Hidden", category: "Lunch", price: 130, isActive: true, isAvailable: false },
      { name: "Inactive dish", description: "Hidden", category: "Lunch", price: 140, isActive: false, isAvailable: true },
    ]);

    const menu = await getPublicMenuItems();
    expect(menu).toHaveLength(1);
    expect(menu[0]).toMatchObject({ name: "Public dish", description: "Public description", category: "Lunch", price: 120 });
    expect(menu[0]).not.toHaveProperty("imageUrl");
    expect(menu[0]).not.toHaveProperty("isActive");
    expect(menu[0]).not.toHaveProperty("isAvailable");
  });
});
