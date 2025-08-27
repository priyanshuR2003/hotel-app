const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Restaurant = require('../models/Restaurant');

// Verify JWT token
const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
      return res.status(401).json({ error: 'Access token required' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.userId).select('-password');
    
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'User not found or inactive' });
    }

    req.user = user;
    next();
  } catch (error) {
    return res.status(403).json({ error: 'Invalid or expired token' });
  }
};

// Check if user is admin
const requireAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
};

// Check if user is restaurant owner
const requireOwner = (req, res, next) => {
  if (req.user.role !== 'owner') {
    return res.status(403).json({ error: 'Restaurant owner access required' });
  }
  next();
};

// Check if user owns the restaurant
const requireRestaurantOwnership = async (req, res, next) => {
  try {
    const restaurantId = req.params.restaurantId || req.body.restaurantId || req.query.restaurantId;
    
    if (!restaurantId) {
      return res.status(400).json({ error: 'Restaurant ID required' });
    }

    const restaurant = await Restaurant.findOne({
      _id: restaurantId,
      'owner.userId': req.user._id
    });

    if (!restaurant) {
      return res.status(403).json({ error: 'Access denied: You do not own this restaurant' });
    }

    req.restaurant = restaurant;
    next();
  } catch (error) {
    return res.status(500).json({ error: 'Server error' });
  }
};

// Get user's restaurant (for owner routes)
const getUserRestaurant = async (req, res, next) => {
  try {
    const restaurant = await Restaurant.findOne({ 'owner.userId': req.user._id });
    
    if (!restaurant) {
      return res.status(404).json({ error: 'Restaurant not found for this user' });
    }

    req.restaurant = restaurant;
    next();
  } catch (error) {
    return res.status(500).json({ error: 'Server error' });
  }
};

module.exports = {
  authenticateToken,
  requireAdmin,
  requireOwner,
  requireRestaurantOwnership,
  getUserRestaurant
};