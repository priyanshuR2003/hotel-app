const express = require('express');
const QRCode = require('qrcode');
const Table = require('../models/Table');
const { authenticateToken, requireOwner, getUserRestaurant } = require('../middleware/auth');
const { validate } = require('../middleware/validation');
const { createAuditLog } = require('../services/auditService');
const router = express.Router();

// Apply authentication middleware to all table routes
router.use(authenticateToken, requireOwner, getUserRestaurant);

// POST /tables - Create table (with QR generation)
router.post('/', validate('table'), async (req, res) => {
  try {
    const { name, capacity, location } = req.validatedData;
    
    // Check if table name already exists for this restaurant
    const existingTable = await Table.findOne({
      restaurantId: req.restaurant._id,
      name: name
    });
    
    if (existingTable) {
      return res.status(400).json({ error: 'Table with this name already exists' });
    }

    // Create table
    const table = new Table({
      restaurantId: req.restaurant._id,
      name,
      capacity: capacity || 4,
      location
    });

    // Generate QR code URL for the table
    const qrData = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/visitor/menu/${req.restaurant._id}/${table._id}`;
    const qrCodeUrl = await QRCode.toDataURL(qrData);
    table.qrCodeUrl = qrCodeUrl;

    await table.save();

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'TABLE_CREATED',
      resource: 'table',
      resourceId: table._id,
      metadata: { 
        tableName: table.name,
        capacity: table.capacity
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    res.status(201).json({
      message: 'Table created successfully',
      table
    });
  } catch (error) {
    console.error('Create table error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /tables - List tables for my restaurant
router.get('/', async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const skip = (page - 1) * limit;

    // Build query
    const query = { restaurantId: req.restaurant._id };
    if (status) query.status = status;

    // Get tables
    const tables = await Table.find(query)
      .sort({ name: 1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Table.countDocuments(query);

    res.json({
      tables,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get tables error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /tables/:id - Edit table (name, active/inactive)
router.patch('/:id', validate('table'), async (req, res) => {
  try {
    const { name, capacity, location, status } = req.validatedData;
    
    // Find table
    const table = await Table.findOne({
      _id: req.params.id,
      restaurantId: req.restaurant._id
    });

    if (!table) {
      return res.status(404).json({ error: 'Table not found' });
    }

    // Check if new name conflicts with existing table
    if (name && name !== table.name) {
      const existingTable = await Table.findOne({
        restaurantId: req.restaurant._id,
        name: name,
        _id: { $ne: table._id }
      });
      
      if (existingTable) {
        return res.status(400).json({ error: 'Table with this name already exists' });
      }
    }

    // Update table
    const updateData = {};
    if (name) updateData.name = name;
    if (capacity) updateData.capacity = capacity;
    if (location !== undefined) updateData.location = location;
    if (status) updateData.status = status;

    Object.assign(table, updateData);
    await table.save();

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'TABLE_UPDATED',
      resource: 'table',
      resourceId: table._id,
      metadata: { 
        tableName: table.name,
        updatedFields: Object.keys(updateData)
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    res.json({
      message: 'Table updated successfully',
      table
    });
  } catch (error) {
    console.error('Update table error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /tables/:id - Delete table
router.delete('/:id', async (req, res) => {
  try {
    // Find table
    const table = await Table.findOne({
      _id: req.params.id,
      restaurantId: req.restaurant._id
    });

    if (!table) {
      return res.status(404).json({ error: 'Table not found' });
    }

    // Check if table is currently occupied
    if (table.isOccupied) {
      return res.status(400).json({ error: 'Cannot delete occupied table' });
    }

    // Delete table
    await Table.findByIdAndDelete(table._id);

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'TABLE_DELETED',
      resource: 'table',
      resourceId: table._id,
      metadata: { 
        tableName: table.name
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      severity: 'medium'
    });

    res.json({
      message: 'Table deleted successfully'
    });
  } catch (error) {
    console.error('Delete table error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /tables/:id/qr - Get QR code for specific table
router.get('/:id/qr', async (req, res) => {
  try {
    const table = await Table.findOne({
      _id: req.params.id,
      restaurantId: req.restaurant._id
    });

    if (!table) {
      return res.status(404).json({ error: 'Table not found' });
    }

    res.json({
      qrCodeUrl: table.qrCodeUrl,
      tableInfo: {
        name: table.name,
        capacity: table.capacity,
        status: table.status
      }
    });
  } catch (error) {
    console.error('Get table QR error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;