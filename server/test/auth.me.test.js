import request from "supertest";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import User from "../src/models/User.js";
import Role from "../src/models/Role.js";
import Permission from "../src/models/Permission.js";
import RefreshToken from "../src/models/RefreshToken.js";
import { generateAccessToken } from "../src/services/token.service.js";

const id = () => new mongoose.Types.ObjectId().toString();

const createAuthenticatedUser = async ({ status = "ACTIVE", roleActive = true } = {}) => {
  const activePermission = await Permission.create({
    key: `auth-me:active:${id()}`,
    name: "Active permission",
    module: "Auth",
    description: "Active permission for auth profile testing",
    isActive: true,
  });
  const inactivePermission = await Permission.create({
    key: `auth-me:inactive:${id()}`,
    name: "Inactive permission",
    module: "Auth",
    description: "Inactive permission for auth profile testing",
    isActive: false,
  });
  const role = await Role.create({
    name: `AUTH_ME_${id()}`,
    displayName: "Auth profile test role",
    permissions: [activePermission._id, inactivePermission._id],
    isActive: roleActive,
  });
  const user = await User.create({
    firstName: "Profile",
    lastName: "User",
    email: `auth-me-${id()}@example.invalid`,
    phone: "+251911000000",
    passwordHash: "not-returned",
    role: role.name,
    roleRef: role._id,
    status,
    emailVerified: true,
  });
  const sessionId = `auth-me-session-${user._id}`;
  await RefreshToken.create({
    user: user._id,
    familyId: sessionId,
    tokenHash: `auth-me-refresh-${user._id}`,
    tokenVersion: 0,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });

  return {
    user,
    role,
    token: generateAccessToken(user, sessionId),
    activePermission,
  };
};

describe("GET /api/auth/me", () => {
  it("rejects unauthenticated requests", async () => {
    const response = await request(app).get("/api/auth/me");

    expect(response.status).toBe(401);
    expect(response.body.message).toBe("Authentication required");
  });

  it("returns the current profile and only active role permissions", async () => {
    const fixture = await createAuthenticatedUser();

    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${fixture.token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        user: {
          id: fixture.user._id.toString(),
          firstName: "Profile",
          lastName: "User",
          email: fixture.user.email,
          phone: "+251911000000",
          profileImage: null,
          status: "ACTIVE",
        },
        role: {
          id: fixture.role._id.toString(),
          name: fixture.role.name,
        },
        permissions: [fixture.activePermission.key],
      },
    });
    expect(JSON.stringify(response.body)).not.toContain("passwordHash");
    expect(JSON.stringify(response.body)).not.toContain("tokenHash");
  });

  it("rejects inactive users and roles", async () => {
    const inactiveUser = await createAuthenticatedUser({ status: "INACTIVE" });
    const inactiveRole = await createAuthenticatedUser({ roleActive: false });

    const inactiveUserResponse = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${inactiveUser.token}`);
    const inactiveRoleResponse = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${inactiveRole.token}`);

    expect(inactiveUserResponse.status).toBe(401);
    expect(inactiveRoleResponse.status).toBe(401);
  });
});
