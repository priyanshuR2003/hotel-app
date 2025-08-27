const express = require('express');
const Restaurant = require('../models/Restaurant');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const { createAuditLog } = require('../services/auditService');
const router = express.Router();

// Apply authentication middleware to all admin routes
router.use(authenticateToken, requireAdmin);

// GET /admin/restaurants - List all restaurants with filters
router.get('/restaurants', async (req, res) => {
  try {
    const { status, page = 1, limit = 10, search } = req.query;
    const skip = (page - 1) * limit;

    // Build query
    const query = {};
    if (status) query.status = status;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { 'owner.email': { $regex: search, $options: 'i' } }
      ];
    }

    // Get restaurants with owner details
    const restaurants = await Restaurant.find(query)
      .populate('owner.userId', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Restaurant.countDocuments(query);

    res.json({
      restaurants,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get restaurants error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /admin/restaurants/:id/approve - Approve restaurant
router.patch('/restaurants/:id/approve', async (req, res) => {
  try {
    const restaurant = await Restaurant.findById(req.params.id);
    if (!restaurant) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    restaurant.status = 'approved';
    await restaurant.save();

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: restaurant._id,
      action: 'RESTAURANT_APPROVED',
      resource: 'restaurant',
      resourceId: restaurant._id,
      metadata: { restaurantName: restaurant.name },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      severity: 'medium'
    });

    res.json({
      message: 'Restaurant approved successfully',
      restaurant
    });
  } catch (error) {
    console.error('Approve restaurant error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /admin/restaurants/:id/reject - Reject restaurant
router.patch('/restaurants/:id/reject', async (req, res) => {
  try {
    const { reason } = req.body;
    const restaurant = await Restaurant.findById(req.params.id);
    
    if (!restaurant) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    restaurant.status = 'suspended';
    await restaurant.save();

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: restaurant._id,
      action: 'RESTAURANT_REJECTED',
      resource: 'restaurant',
      resourceId: restaurant._id,
      metadata: { 
        restaurantName: restaurant.name,
        reason: reason || 'No reason provided'
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      severity: 'medium'
    });

    res.json({
      message: 'Restaurant rejected successfully',
      restaurant
    });
  } catch (error) {
    console.error('Reject restaurant error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /admin/restaurants/:id/suspend - Suspend restaurant
router.patch('/restaurants/:id/suspend', async (req, res) => {
  try {
    const { reason } = req.body;
    const restaurant = await Restaurant.findById(req.params.id);
    
    if (!restaurant) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    restaurant.status = 'suspended';
    await restaurant.save();

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: restaurant._id,
      action: 'RESTAURANT_SUSPENDED',
      resource: 'restaurant',
      resourceId: restaurant._id,
      metadata: { 
        restaurantName: restaurant.name,
        reason: reason || 'No reason provided'
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      severity: 'high'
    });

    res.json({
      message: 'Restaurant suspended successfully',
      restaurant
    });
  } catch (error) {
    console.error('Suspend restaurant error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /admin/audit-logs - View audit logs
router.get('/audit-logs', async (req, res) => {
  try {
    const { 
      restaurantId, 
      startDate, 
      endDate, 
      action, 
      severity,
      page = 1, 
      limit = 50 
    } = req.query;
    
    const skip = (page - 1) * limit;

    // Build query
    const query = {};
    if (restaurantId) query.restaurantId = restaurantId;
    if (action) query.action = action;
    if (severity) query.severity = severity;
    
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }

    // Get audit logs with actor and restaurant details
    const logs = await AuditLog.find(query)
      .populate('actor', 'name email')
      .populate('restaurantId', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await AuditLog.countDocuments(query);

    res.json({
      logs,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get audit logs error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /admin/stats - Admin dashboard statistics
router.get('/stats', async (req, res) => {
  try {
    const [
      totalRestaurants,
      pendingRestaurants,
      approvedRestaurants,
      suspendedRestaurants,
      totalUsers,
      recentLogs
    ] = await Promise.all([
      Restaurant.countDocuments(),
      Restaurant.countDocuments({ status: 'pending' }),
      Restaurant.countDocuments({ status: 'approved' }),
      Restaurant.countDocuments({ status: 'suspended' }),
      User.countDocuments({ role: 'owner' }),
      AuditLog.find()
        .populate('actor', 'name email')
        .sort({ createdAt: -1 })
        .limit(10)
    ]);

    res.json({
      restaurants: {
        total: totalRestaurants,
        pending: pendingRestaurants,
        approved: approvedRestaurants,
        suspended: suspendedRestaurants
      },
      totalUsers,
      recentActivity: recentLogs
    });
  } catch (error) {
    console.error('Get admin stats error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;