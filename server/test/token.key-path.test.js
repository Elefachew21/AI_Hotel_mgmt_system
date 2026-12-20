import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolvePrivateKeyPath } from "../src/services/token.service.js";

describe("JWT key path selection", () => {
  it("uses the existing repository key for local development", () => {
    expect(resolvePrivateKeyPath({ nodeEnv: "development", render: undefined })).toBe(
      path.resolve(process.cwd(), "keys/private.pem"),
    );
  });

  it("uses the Render secret file in production", () => {
    expect(resolvePrivateKeyPath({ nodeEnv: "production", render: undefined })).toBe("/etc/secrets/private.pem");
  });

  it("uses the Render secret file when Render marks the runtime explicitly", () => {
    expect(resolvePrivateKeyPath({ nodeEnv: "development", render: "true" })).toBe("/etc/secrets/private.pem");
  });
});
