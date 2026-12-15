const validate = (schema, { stripUnknown = true } = {}) => {
    return (req, res, next) => {
        const { error, value } = schema.validate(req.body, {
            abortEarly: false,
            stripUnknown
        });
        if (error) {
            return res.status(400).json({
                success: false,
                message: "Please correct the highlighted fields.",
                errors: error.details.map((detail) => detail.message)
            });

        };
        req.body = value;
        next();
    };
}
export { validate }
