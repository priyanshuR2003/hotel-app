const express = require('express');
const Restaurant = require('../models/Restaurant');
const { authenticateToken, requireOwner, getUserRestaurant } = require('../middleware/auth');
const { validate } = require('../middleware/validation');
const { createAuditLog } = require('../services/auditService');
const router = express.Router();

// Apply authentication middleware to all restaurant routes
router.use(authenticateToken, requireOwner);

// GET /restaurants/me - Get my restaurant profile
router.get('/me', getUserRestaurant, async (req, res) => {
  try {
    res.json({
      restaurant: req.restaurant
    });
  } catch (error) {
    console.error('Get restaurant profile error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /restaurants/me - Update my restaurant details
router.patch('/me', getUserRestaurant, validate('restaurant'), async (req, res) => {
  try {
    const updateData = req.validatedData;
    
    // Update restaurant
    Object.assign(req.restaurant, updateData);
    await req.restaurant.save();

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'RESTAURANT_UPDATED',
      resource: 'restaurant',
      resourceId: req.restaurant._id,
      metadata: { 
        updatedFields: Object.keys(updateData),
        restaurantName: req.restaurant.name
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    res.json({
      message: 'Restaurant updated successfully',
      restaurant: req.restaurant
    });
  } catch (error) {
    console.error('Update restaurant error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /restaurants - Create restaurant (for new owners)
router.post('/', validate('restaurant'), async (req, res) => {
  try {
    const restaurantData = req.validatedData;
    
    // Check if user already has a restaurant
    const existingRestaurant = await Restaurant.findOne({ 'owner.userId': req.user._id });
    if (existingRestaurant) {
      return res.status(400).json({ error: 'You already have a restaurant registered' });
    }

    // Create restaurant
    const restaurant = new Restaurant({
      ...restaurantData,
      owner: {
        userId: req.user._id,
        email: req.user.email
      }
    });
    await restaurant.save();

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: restaurant._id,
      action: 'RESTAURANT_CREATED',
      resource: 'restaurant',
      resourceId: restaurant._id,
      metadata: { 
        restaurantName: restaurant.name,
        ownerEmail: req.user.email
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      severity: 'medium'
    });

    res.status(201).json({
      message: 'Restaurant created successfully. It will be reviewed by an admin.',
      restaurant
    });
  } catch (error) {
    console.error('Create restaurant error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;