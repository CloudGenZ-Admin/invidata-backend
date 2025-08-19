// export const validate = (schema) => {
//   return (req, res, next) => {
   
//     const allowedFields = Object.keys(schema.describe().keys);
//     const filteredBody = {};
//     for (const key of allowedFields) {
//       if (req.body[key] !== undefined) filteredBody[key] = req.body[key];
//     }
//     const { error } = schema.validate(filteredBody, { abortEarly: false });
//     if (error) {
//       return res.status(400).json({
//         message: 'Validation failed',
//         errors: error.details.map(d => d.message),
//       });
//     }
    
//     req.body = filteredBody;
//     next();
//   };
// };

export const validate = (schema) => {
  return (req, res, next) => {
    let data = req.method === 'GET' ? req.query : req.body;
    const allowedFields = Object.keys(schema.describe().keys);
    const filtered = {};
    for (const key of allowedFields) {
      if (data[key] !== undefined) filtered[key] = data[key];
    }
    const { error, value } = schema.validate(filtered, { abortEarly: false });
    if (error) {
      return res.status(400).json({
        message: 'Validation failed',
        errors: error.details.map(d => d.message),
      });
    }
    
    if (req.method === 'GET') req.validatedQuery = value;
    else req.body = value;
    next();
  };
};


export const validateParams = (schema) => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.params, { abortEarly: false });
    if (error) {
     
      return res.status(400).json({
        message: 'Invalid URL parameter(s)',
        errors: error.details.map(d => d.message),
      });
    }
    
   
    req.params = value; 
    next();
  };
};