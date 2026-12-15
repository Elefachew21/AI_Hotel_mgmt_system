import {
  getUsers,
  getUserById,
  createStaff,
  updateStaff,
  getAssignableStaffRoles,
} from "../services/user.service.js";

const listAssignableStaffRoles = async (req, res, next) => {
  try { return res.status(200).json({ success: true, data: { roles: await getAssignableStaffRoles(req.user.id) } }); } catch (error) { return next(error); }
};

const listUsers = async (req, res, next) => {
  try {
    const allowedStatuses = new Set(["ACTIVE", "INACTIVE", "SUSPENDED"]);
    const allowedAccountTypes = new Set(["staff", "guest"]);
    const query = req.query || {};
    const status = typeof query.status === "string" ? query.status.trim().toUpperCase() : "";
    const accountType = typeof query.accountType === "string" ? query.accountType.trim().toLowerCase() : "";
    const emailVerified = typeof query.emailVerified === "string" ? query.emailVerified.trim().toLowerCase() : "";
    if (status && !allowedStatuses.has(status)) return res.status(400).json({ success: false, message: "Invalid account status filter." });
    if (accountType && !allowedAccountTypes.has(accountType)) return res.status(400).json({ success: false, message: "Invalid account type filter." });
    if (emailVerified && !["true", "false"].includes(emailVerified)) return res.status(400).json({ success: false, message: "Invalid email verification filter." });
    const result = await getUsers({ ...query, status, accountType, emailVerified });

    return res.status(200).json({
      success: true,
      data: {
        users: result.users,
      },
      pagination: result.pagination,
    });
  } catch (error) {
    next(error);
  }
};
const getUser = async (req, res, next) => {
  try {
    const user = await getUserById(req.params.id);

    if (!user) {
      const error = new Error("User not found.");
      error.statusCode = 404;
      throw error;
    }

    res.status(200).json({
      success: true,
      data: {
        user,
      },
    });
  } catch (error) {
    next(error);
  }
};

const createStaffUser = async (req, res, next) => {
  try {
    const { user, verificationEmailSent } = await createStaff({
      username: req.body.username,
      firstName: req.body.firstName,
      lastName: req.body.lastName,
      email: req.body.email,
      phone: req.body.phone,
      password: req.body.password,
      roleId: req.body.roleId,
      actorId: req.user.id,
      requestId: req.id ?? null,
    });

    return res.status(201).json({
      success: true,
      message: verificationEmailSent
        ? "Staff account created and verification email sent successfully."
        : "Staff account created, but verification email could not be sent. Please resend verification.",
      data: {
        user: {
          id: user._id,
          username: user.username,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          phone: user.phone,
          role: user.role,
          roleRef: user.roleRef,
          status: user.status,
          emailVerified: user.emailVerified,
          createdAt: user.createdAt,
        },
        verificationEmailSent,
      },
    });
  } catch (error) {
    return next(error);
  }
};
const updateStaffUser = async (req, res, next) => {
  try {
    const user = await updateStaff({
      userId: req.params.id,
      actorId: req.user.id,
      updates: req.body,
      requestId: req.id ?? null,
    });

    return res.status(200).json({
      success: true,
      message: "Staff account updated successfully",
      data: {
        user: {
          id: user._id,
          username: user.username,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          phone: user.phone,
          role: user.role,
          roleRef: user.roleRef,
          status: user.status,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

export { getUser, listUsers, createStaffUser, updateStaffUser, listAssignableStaffRoles };
