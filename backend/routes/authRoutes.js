const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Restaurant = require('../models/Restaurant');
const { validate } = require('../middleware/validation');
const { createAuditLog } = require('../services/auditService');
const router = express.Router();

// Generate JWT token
const generateToken = (userId) => {
  return jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: '24h' });
};

// POST /auth/login
router.post('/login', validate('login'), async (req, res) => {
  try {
    const { email, password } = req.validatedData;
    
    // Find user
    const user = await User.findOne({ email, isActive: true });
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Check password
    const isValidPassword = await user.comparePassword(password);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Update last login
    user.lastLogin = new Date();
    await user.save();

    // Generate token
    const token = generateToken(user._id);

    // Get restaurant info if owner
    let restaurantInfo = null;
    if (user.role === 'owner') {
      const restaurant = await Restaurant.findOne({ 'owner.userId': user._id });
      restaurantInfo = restaurant ? {
        _id: restaurant._id,
        name: restaurant.name,
        status: restaurant.status
      } : null;
    }

    // Create audit log
    await createAuditLog({
      actor: user._id,
      action: 'LOGIN',
      resource: 'auth',
      metadata: { email },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    res.json({
      token,
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        role: user.role
      },
      restaurant: restaurantInfo
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /auth/register-owner
router.post('/register-owner', validate('register'), async (req, res) => {
  try {
    const { name, email, password } = req.validatedData;

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ error: 'User already exists with this email' });
    }

    // Create user
    const user = new User({
      name,
      email,
      password,
      role: 'owner'
    });
    await user.save();

    // Create audit log
    await createAuditLog({
      actor: user._id,
      action: 'REGISTER',
      resource: 'user',
      metadata: { email, role: 'owner' },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    res.status(201).json({
      message: 'Owner registration successful. Your account will be reviewed by an admin.',
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /auth/register-admin (system only)
router.post('/register-admin', validate('register'), async (req, res) => {
  try {
    const { name, email, password } = req.validatedData;

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ error: 'User already exists with this email' });
    }

    // Create admin user
    const user = new User({
      name,
      email,
      password,
      role: 'admin'
    });
    await user.save();

    // Create audit log
    await createAuditLog({
      actor: user._id,
      action: 'REGISTER_ADMIN',
      resource: 'user',
      metadata: { email, role: 'admin' },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      severity: 'high'
    });

    res.status(201).json({
      message: 'Admin registration successful',
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Admin registration error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;