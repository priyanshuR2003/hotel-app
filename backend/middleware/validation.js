const Joi = require('joi');

// Validation schemas
const schemas = {
  register: Joi.object({
    name: Joi.string().min(2).max(50).required(),
    email: Joi.string().email().required(),
    password: Joi.string().min(6).required(),
    role: Joi.string().valid('admin', 'owner').required()
  }),

  login: Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().required()
  }),

  restaurant: Joi.object({
    name: Joi.string().min(2).max(100).required(),
    address: Joi.string().max(500),
    timings: Joi.string().max(100),
    numberOfTables: Joi.number().min(1).max(200),
    phone: Joi.string().pattern(/^[0-9]{10}$/),
    cuisine: Joi.array().items(Joi.string()),
    description: Joi.string().max(1000)
  }),

  table: Joi.object({
    name: Joi.string().min(1).max(20).required(),
    capacity: Joi.number().min(1).max(20),
    location: Joi.string().max(100)
  }),

  menuItem: Joi.object({
    name: Joi.string().min(1).max(100).required(),
    price: Joi.number().min(0).required(),
    category: Joi.string().min(1).max(50).required(),
    description: Joi.string().max(500),
    tags: Joi.array().items(Joi.string()),
    preparationTime: Joi.number().min(1).max(180),
    isVegetarian: Joi.boolean(),
    isVegan: Joi.boolean(),
    isGlutenFree: Joi.boolean()
  }),

  order: Joi.object({
    restaurantId: Joi.string().hex().length(24).required(),
    tableId: Joi.string().hex().length(24).required(),
    items: Joi.array().items(
      Joi.object({
        menuItemId: Joi.string().hex().length(24).required(),
        qty: Joi.number().min(1).max(50).required(),
        specialInstructions: Joi.string().max(200)
      })
    ).min(1).required(),
    customerName: Joi.string().max(50),
    customerPhone: Joi.string().pattern(/^[0-9]{10}$/)
  })
};

// Validation middleware factory
const validate = (schemaName) => {
  return (req, res, next) => {
    const schema = schemas[schemaName];
    if (!schema) {
      return res.status(500).json({ error: 'Validation schema not found' });
    }

    const { error, value } = schema.validate(req.body, { 
      stripUnknown: true,
      abortEarly: false 
    });

    if (error) {
      const errors = error.details.map(detail => ({
        field: detail.path.join('.'),
        message: detail.message
      }));
      return res.status(400).json({ error: 'Validation failed', details: errors });
    }

    req.validatedData = value;
    next();
  };
};

module.exports = { validate };