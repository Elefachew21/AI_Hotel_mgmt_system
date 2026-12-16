import { beforeEach, describe, expect, it } from "vitest";
import MenuItem from "../src/models/MenuItem.js";
import { createMenuItem, getAllMenuItems, getPublicMenuItems, setMenuItemAvailability, updateMenuItem } from "../src/services/menuItem.service.js";

beforeEach(async () => {
  await MenuItem.deleteMany({});
});

describe("restaurant menu CRUD and visibility", () => {
  it("creates and edits a food item without an image", async () => {
    const created = await createMenuItem({ name: "Test Salad", description: "Fresh salad", category: "Food", price: 80 });
    expect(created).toMatchObject({ name: "Test Salad", price: 80, isActive: true, isAvailable: true });
    const edited = await updateMenuItem(created._id, { name: "Updated Salad", description: "Updated description", category: "Lunch", price: 95, isActive: false, isAvailable: false });
    expect(edited).toMatchObject({ name: "Updated Salad", category: "Lunch", price: 95, isActive: false, isAvailable: false });
    expect(await getAllMenuItems()).toHaveLength(1);
    expect(await getPublicMenuItems()).toHaveLength(0);
  });

  it("changes availability without changing publication state", async () => {
    const created = await createMenuItem({ name: "Test Drink", category: "Drinks", price: 30 });
    await setMenuItemAvailability(created._id, false);
    expect((await MenuItem.findById(created._id).lean()).isActive).toBe(true);
    expect(await getPublicMenuItems()).toHaveLength(0);
    await setMenuItemAvailability(created._id, true);
    expect(await getPublicMenuItems()).toHaveLength(1);
  });
});
