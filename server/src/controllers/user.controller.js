import {
  getUsers,
  getUserById,
  createStaff,
} from "../services/user.service.js";

const listUsers = async (req, res, next) => {
  try {
    const result = await getUsers(req.query.page, req.query.limit);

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

export { getUser, listUsers, createStaffUser };
