import Joi from "joi";
const registerSchema = Joi.object({
  firstName: Joi.string().required().trim().min(2).max(50),
  lastName: Joi.string().required().trim().min(2).max(50),
  email: Joi.string().email().required().trim().lowercase(),
  phone: Joi.string().optional().trim().min(7).max(20),
  password: Joi.string()
    .required()
    .min(8)
    .max(128)
    .pattern(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/,
    )
    .messages({
      "string.pattern.base":
        "Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character",
    }),
});

const loginSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().required(),
  password: Joi.string().required(),
});

const createStaffSchema = Joi.object({
  username: Joi.string()
    .trim()
    .lowercase()
    .min(3)
    .max(30)
    .optional()
    .allow(null, ""),

  firstName: Joi.string().trim().min(2).max(50).required(),

  lastName: Joi.string().trim().min(2).max(50).required(),

  email: Joi.string().lowercase().trim().email().required(),

  phone: Joi.string().trim().min(7).max(20).optional(),

  password: Joi.string()
    .min(8)
    .max(128)
    .required()
    .pattern(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/,
    )
    .messages({
      "string.pattern.base":
        "Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character",
    }),

  roleId: Joi.string().hex().length(24).required(),
});

const forgotPasswordSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().required(),
}).unknown(false);

const resetPasswordSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().required(),

  code: Joi.string()
    .pattern(/^\d{6}$/)
    .required(),

  password: Joi.string()
    .min(8)
    .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/)
    .required(),
}).unknown(false);

const verifyEmailSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().required(),

  code: Joi.string()
    .pattern(/^\d{6}$/)
    .required(),
}).unknown(false);

const resendVerificationSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().required(),
}).unknown(false);
const profileUpdateSchema = Joi.object({
  firstName: Joi.string().trim().min(2).max(50),
  lastName: Joi.string().trim().min(2).max(50),
  phone: Joi.string().trim().min(7).max(20).allow(""),
  removeProfileImage: Joi.boolean().truthy("true").falsy("false").default(false),
}).min(1).unknown(false);
const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().required(),
  newPassword: Joi.string().min(8).max(128).pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/).required(),
  confirmPassword: Joi.string().valid(Joi.ref("newPassword")).required().messages({ "any.only": "Passwords do not match" }),
}).unknown(false);
const updateStaffSchema = Joi.object({
  username: Joi.string().trim().min(2).max(50),

  firstName: Joi.string().trim().min(2).max(50),

  lastName: Joi.string().trim().min(2).max(50),

  phone: Joi.string().trim().min(7).max(20).allow(""),

  roleId: Joi.string().hex().length(24),

  status: Joi.string().valid("ACTIVE", "INACTIVE", "SUSPENDED"),
});
export {
  registerSchema,
  loginSchema,
  createStaffSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  updateStaffSchema,
  profileUpdateSchema,
  changePasswordSchema,
};
