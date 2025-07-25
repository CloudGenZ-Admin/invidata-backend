export const validate = (schema) => {
  return (req, res, next) => {
    // Only validate fields defined in the schema (ignore file fields)
    const allowedFields = Object.keys(schema.describe().keys);
    const filteredBody = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) filteredBody[key] = req.body[key];
    }
    const { error } = schema.validate(filteredBody, { abortEarly: false });
    if (error) {
      return res.status(400).json({
        message: 'Validation failed',
        errors: error.details.map(d => d.message),
      });
    }
    // Replace req.body with filteredBody so controller only sees allowed fields
    req.body = filteredBody;
    next();
  };
};