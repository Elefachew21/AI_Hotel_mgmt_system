import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import User from "../models/User.js";
import Role from "../models/Role.js";
import MediaReference from "../models/MediaReference.js";
import { persistImageForOwner, deleteMediaAsset } from "../media/media.service.js";
import { revokeAllRefreshSessions } from "./refreshToken.service.js";
dotenv.config();

 const hashPassword = async (password) => {
    return await bcrypt.hash(password,Number(process.env.BCRYPT_SALT_ROUNDS|| 12));
};

 const comparePassword = async (password, passwordHash) => {
    return await bcrypt.compare(password, passwordHash);
};

const profileFields = "firstName lastName email phone status roleRef";
const profileImageReference = async (userId) => MediaReference.findOne({ ownerType: "User", ownerId: userId, purpose: "PROFILE_IMAGE" }).populate("mediaAsset", "_id processingStatus").lean();
const serializeProfile = async (user) => {
    const reference = await profileImageReference(user._id);
    const image = reference?.mediaAsset?.processingStatus === "STORED" ? { assetId: reference.mediaAsset._id, url: `/api/auth/me/profile-image/${reference.mediaAsset._id}/DISPLAY` } : null;
    return { id: user._id, firstName: user.firstName, lastName: user.lastName, email: user.email, phone: user.phone, status: user.status, profileImage: image };
};

const getAuthenticatedProfile = async (userId) => {
    const user = await User.findOne({ _id: userId, status: "ACTIVE" }).select(profileFields);
    if (!user) { const error = new Error("User account not found"); error.statusCode = 404; throw error; }
    return serializeProfile(user);
};

const updateAuthenticatedProfile = async ({ userId, data, file }) => {
    const user = await User.findOne({ _id: userId, status: "ACTIVE" }).select(profileFields);
    if (!user) { const error = new Error("User account not found"); error.statusCode = 404; throw error; }
    const updates = {};
    for (const field of ["firstName", "lastName", "phone"]) if (data[field] !== undefined) updates[field] = data[field];
    if (Object.keys(updates).length) Object.assign(user, updates);
    let newAssetId = null;
    let previousAssetIds = [];
    if (file) {
        const persisted = await persistImageForOwner({ ...file, createdBy: user._id, ownerType: "User", ownerId: user._id, purpose: "PROFILE_IMAGE", replaceExisting: true });
        newAssetId = persisted.asset._id;
        previousAssetIds = persisted.previousAssetIds || [];
    } else if (data.removeProfileImage === true) {
        const reference = await profileImageReference(user._id);
        if (reference) {
            await MediaReference.deleteOne({ _id: reference._id });
            previousAssetIds = [reference.mediaAsset._id];
        }
    }
    await user.save();
    for (const assetId of previousAssetIds) await deleteMediaAsset(assetId).catch(() => undefined);
    return serializeProfile(user);
};

const changeAuthenticatedPassword = async ({ userId, currentPassword, newPassword }) => {
    const user = await User.findOne({ _id: userId, status: "ACTIVE" }).select("+passwordHash tokenVersion");
    if (!user || !(await comparePassword(currentPassword, user.passwordHash))) { const error = new Error("Current password is incorrect"); error.statusCode = 400; throw error; }
    user.passwordHash = await hashPassword(newPassword);
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await revokeAllRefreshSessions(user._id);
    await user.save();
    return { message: "Password changed successfully. Please sign in again." };
};

 const findUserByEmail = async (email) => {
    return await User.findOne({
        email: email.toLowerCase().trim()
    }).select("+passwordHash tokenVersion status role emailVerified");
};
const createUser = async({
    firstName,
    lastName,
    email,
    phone,
    password
}) => {
    const existingUser = await User.findOne({
        email: email.toLowerCase().trim()
    });
    if (existingUser) {
        const error = new Error("Email is already Registered");
        error.statusCode = 409;
        throw error;
    }
    const guestRole = await Role.findOne({ name: "GUEST", isActive: true }).select("_id");
    if (!guestRole) {
        const error = new Error("Active GUEST role is not configured");
        error.statusCode = 503;
        throw error;
    }
    const passwordHash = await hashPassword(password);
    const user = await User.create({
        firstName,
        lastName,
        email,
        phone,
        passwordHash,
        role:"GUEST",
        roleRef: guestRole._id
    })
    return user;
}
export  { hashPassword, comparePassword, findUserByEmail, createUser, getAuthenticatedProfile, updateAuthenticatedProfile, changeAuthenticatedPassword };
