import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  config: vi.fn(),
  uploadStream: vi.fn(),
  destroy: vi.fn(),
  resource: vi.fn(),
  privateDownloadUrl: vi.fn(),
}));

vi.mock("cloudinary", () => ({ v2: {
  config: mocks.config,
  uploader: { upload_stream: mocks.uploadStream, destroy: mocks.destroy },
  api: { resource: mocks.resource },
  utils: { private_download_url: mocks.privateDownloadUrl },
} }));

const originalEnv = { ...process.env };
const configureTestProvider = () => {
  process.env.MEDIA_PROVIDER = "cloudinary";
  process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
  process.env.CLOUDINARY_API_KEY = "test-key";
  process.env.CLOUDINARY_API_SECRET = "test-secret";
  process.env.CLOUDINARY_FOLDER = "test-folder";
};

afterEach(() => {
  vi.restoreAllMocks();
  for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
  Object.assign(process.env, originalEnv);
  mocks.uploadStream.mockReset(); mocks.destroy.mockReset(); mocks.resource.mockReset(); mocks.privateDownloadUrl.mockReset(); mocks.config.mockReset();
});

describe("Cloudinary provider contract", () => {
  it("validates provider selection and requires Cloudinary configuration only when selected", async () => {
    process.env.MEDIA_PROVIDER = "local";
    const { getMediaConfig } = await import("../src/media/media.config.js");
    expect(getMediaConfig().provider).toBe("LOCAL");
    process.env.MEDIA_PROVIDER = "invalid";
    expect(() => getMediaConfig()).toThrow(/MEDIA_PROVIDER/);
    process.env.MEDIA_PROVIDER = "cloudinary";
    delete process.env.CLOUDINARY_CLOUD_NAME;
    expect(() => getMediaConfig()).toThrow(/CLOUDINARY_CLOUD_NAME/);
  });

  it("uploads deterministic authenticated original and derivative identifiers", async () => {
    configureTestProvider();
    mocks.uploadStream.mockImplementation((options, callback) => ({ end: () => callback(null, { public_id: options.public_id, resource_type: "image", format: "webp", bytes: 12, width: 10, height: 8 }) }));
    const { cloudinaryProvider } = await import("../src/media/providers/cloudinary.provider.js");
    const original = await cloudinaryProvider.upload({ buffer: Buffer.from("original"), contentHash: "a".repeat(64), purpose: "ORIGINAL", mimeType: "image/png" });
    const display = await cloudinaryProvider.upload({ buffer: Buffer.from("display"), contentHash: "a".repeat(64), purpose: "DISPLAY", mimeType: "image/webp" });
    expect(original.provider).toBe("CLOUDINARY");
    expect(original.providerAssetId).toBe("test-folder/" + "a".repeat(64) + "/original");
    expect(display.providerAssetId).toContain("/display");
    expect(mocks.uploadStream).toHaveBeenCalledTimes(2);
    expect(mocks.uploadStream.mock.calls[0][0]).toMatchObject({ resource_type: "image", type: "authenticated", overwrite: false });
  });

  it("retrieves private media through a short-lived signed download reference", async () => {
    configureTestProvider();
    mocks.privateDownloadUrl.mockReturnValue("https://signed.example.invalid/media");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => Uint8Array.from([1, 2, 3]).buffer }));
    const { cloudinaryProvider } = await import("../src/media/providers/cloudinary.provider.js");
    const result = await cloudinaryProvider.read({ providerAssetId: "test-folder/hash/display", providerResourceType: "image", mimeType: "image/webp" });
    expect(result).toEqual(Buffer.from([1, 2, 3]));
    expect(mocks.privateDownloadUrl).toHaveBeenCalledWith("test-folder/hash/display", "webp", expect.objectContaining({ type: "authenticated", expires_at: expect.any(Number) }));
    vi.unstubAllGlobals();
  });

  it("deletes authenticated provider objects and tolerates already-missing objects", async () => {
    configureTestProvider();
    mocks.destroy.mockImplementation((_id, _options, callback) => callback(null, { result: "ok" }));
    const { cloudinaryProvider } = await import("../src/media/providers/cloudinary.provider.js");
    await expect(cloudinaryProvider.delete({ providerAssetId: "test-folder/hash/original", providerResourceType: "image" })).resolves.toBeUndefined();
    expect(mocks.destroy).toHaveBeenCalledWith("test-folder/hash/original", expect.objectContaining({ type: "authenticated" }), expect.any(Function));
  });
});
