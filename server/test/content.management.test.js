import { describe, expect, it } from "vitest";
import Facility from "../src/models/Facility.js";
import HotelService from "../src/models/HotelService.js";
import RestaurantProfile from "../src/models/RestaurantProfile.js";
import GalleryEntry from "../src/models/GalleryEntry.js";
import { createContent, deleteContent, listContent, updateContent } from "../src/services/content.service.js";

describe("facilities and services content", () => {
  it("keeps public results limited to active and published records", async () => {
    await Facility.create([
      { name: "Published facility", description: "Visible", isActive: true, isPublished: true },
      { name: "Draft facility", description: "Hidden", isActive: true, isPublished: false },
      { name: "Inactive facility", description: "Hidden", isActive: false, isPublished: true },
    ]);

    const publicItems = await listContent("facilities", { publicOnly: true });
    expect(publicItems).toHaveLength(1);
    expect(publicItems[0]).toMatchObject({ name: "Published facility", description: "Visible" });
    expect(publicItems[0]).not.toHaveProperty("isActive");
    expect(publicItems[0]).not.toHaveProperty("isPublished");
  });

  it("updates service content without changing its identity", async () => {
    const service = await HotelService.create({ name: "Original service", isActive: true, isPublished: false });
    const updated = await updateContent("services", service._id, { name: "Updated service", isPublished: true });
    expect(updated).toMatchObject({ _id: service._id, name: "Updated service", isPublished: true });
    expect(await HotelService.findById(service._id)).toMatchObject({ name: "Updated service", isPublished: true });
  });

  it("supports one publishable restaurant profile", async () => {
    const profile = await RestaurantProfile.create({ name: "Verified restaurant", description: "Published description", cuisine: "Dining", isActive: true, isPublished: true, highlights: ["Verified highlight"] });
    const publicItems = await listContent("restaurant", { publicOnly: true });
    expect(publicItems).toHaveLength(1);
    expect(publicItems[0]).toMatchObject({ name: "Verified restaurant", cuisine: "Dining", highlights: ["Verified highlight"] });
    expect(publicItems[0]).not.toHaveProperty("isPublished");
    await expect(createContent("restaurant", { name: "Second restaurant" })).rejects.toMatchObject({ statusCode: 409 });
    await RestaurantProfile.deleteOne({ _id: profile._id });
  });

  it("keeps gallery entries unpublished until explicitly published and deletes the entry safely", async () => {
    const entry = await createContent("gallery", { name: "Lobby photograph", altText: "The hotel lobby", category: "Hotel Exterior" });
    expect(entry).toMatchObject({ title: "Lobby photograph", name: "Lobby photograph", isPublished: false });
    expect(await listContent("gallery", { publicOnly: true })).toHaveLength(0);
    await updateContent("gallery", entry._id, { isPublished: true });
    expect(await listContent("gallery", { publicOnly: true })).toHaveLength(1);
    await deleteContent("gallery", entry._id);
    expect(await GalleryEntry.findById(entry._id)).toBeNull();
  });
});
