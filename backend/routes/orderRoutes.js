const express = require('express');
const Order = require('../models/Order');
const MenuItem = require('../models/MenuItem');
const Table = require('../models/Table');
const Bill = require('../models/Bill');
const {
  authenticateToken,
  requireOwner,
  getUserRestaurant,
} = require('../middleware/auth');
const { validate } = require('../middleware/validation');
const { createAuditLog } = require('../services/auditService');
const router = express.Router();

// POST /orders - Place order (visitor) - No auth required
router.post('/', validate('order'), async (req, res) => {
  try {
    const {
      restaurantId,
      tableId,
      items,
      customerName,
      customerPhone,
      visitorSessionId,
    } = req.validatedData;

    // Verify restaurant and table exist
    const table = await Table.findOne({ _id: tableId, restaurantId });
    if (!table || table.status !== 'active') {
      return res.status(404).json({ error: 'Table not found or inactive' });
    }

    // Verify all menu items exist and are available
    const menuItemIds = items.map((item) => item.menuItemId);
    const menuItems = await MenuItem.find({
      _id: { $in: menuItemIds },
      restaurantId,
      availability: true,
    });

    if (menuItems.length !== menuItemIds.length) {
      return res
        .status(400)
        .json({ error: 'Some menu items are not available' });
    }

    // Calculate total amount
    let totalAmount = 0;
    const orderItems = items.map((orderItem) => {
      const menuItem = menuItems.find(
        (mi) => mi._id.toString() === orderItem.menuItemId
      );
      const itemTotal = menuItem.price * orderItem.qty;
      totalAmount += itemTotal;

      return {
        menuItemId: menuItem._id,
        name: menuItem.name,
        price: menuItem.price,
        qty: orderItem.qty,
        specialInstructions: orderItem.specialInstructions,
      };
    });

    // Create order
    const order = new Order({
      restaurantId,
      tableId,
      items: orderItems,
      totalAmount,
      customerName,
      customerPhone,
      visitorSessionId,
      statusHistory: [
        {
          status: 'pending',
          timestamp: new Date(),
          note: 'Order placed',
        },
      ],
    });

    await order.save();

    // Find or create bill for the table
    let bill = await Bill.findOne({
      tableId,
      restaurantId,
      isClosed: false,
    });

    if (!bill) {
      bill = new Bill({
        restaurantId,
        tableId,
        orders: [order._id],
        subtotal: totalAmount,
        totalAmount: totalAmount * 1.05, // Add 5% tax
        taxes: {
          cgst: { rate: 2.5, amount: totalAmount * 0.025 },
          sgst: { rate: 2.5, amount: totalAmount * 0.025 },
        },
      });
    } else {
      bill.orders.push(order._id);
      bill.subtotal += totalAmount;
      const taxAmount = bill.subtotal * 0.05;
      bill.taxes.cgst.amount = bill.subtotal * 0.025;
      bill.taxes.sgst.amount = bill.subtotal * 0.025;
      bill.totalAmount = bill.subtotal + taxAmount;
    }

    await bill.save();

    // Update table occupancy
    if (!table.isOccupied) {
      table.isOccupied = true;
      table.currentBillId = bill._id;
      await table.save();
    }

    // Notify restaurant owner via Socket.IO
    if (req.io) {
      req.io.to(`restaurant:${restaurantId}`).emit('order:placed', {
        orderId: order._id,
        orderNumber: order.orderNumber,
        tableId,
        tableName: table.name,
        items: orderItems,
        totalAmount,
        customerName,
        timestamp: order.createdAt,
      });
    }

    res.status(201).json({
      message: 'Order placed successfully',
      order: {
        _id: order._id,
        orderNumber: order.orderNumber,
        status: order.status,
        totalAmount: order.totalAmount,
        estimatedTime: 20, // Default 20 minutes
      },
      billId: bill._id,
    });
  } catch (error) {
    console.error('Place order error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Apply authentication middleware to owner routes
router.use(authenticateToken, requireOwner, getUserRestaurant);

// GET /orders - List orders (owner, filters: table, status, time)
router.get('/', async (req, res) => {
  try {
    const {
      tableId,
      status,
      startDate,
      endDate,
      page = 1,
      limit = 20,
    } = req.query;

    const skip = (page - 1) * limit;

    // Build query
    const query = { restaurantId: req.restaurant._id };
    if (tableId) query.tableId = tableId;
    if (status) query.status = status;

    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }

    // Get orders with table details
    const orders = await Order.find(query)
      .populate('tableId', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Order.countDocuments(query);

    res.json({
      orders,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get orders error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /orders/:id/accept - Accept order
router.patch('/:id/accept', async (req, res) => {
  try {
    const { estimatedTime } = req.body;

    const order = await Order.findOne({
      _id: req.params.id,
      restaurantId: req.restaurant._id,
    }).populate('tableId', 'name');

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.status !== 'pending') {
      return res.status(400).json({ error: 'Order is not pending' });
    }

    // Update order status
    order.status = 'accepted';
    order.estimatedTime = estimatedTime || 20;
    order.statusHistory.push({
      status: 'accepted',
      timestamp: new Date(),
      note: `Accepted with ${order.estimatedTime} minutes estimated time`,
    });

    await order.save();

    // Notify visitor via Socket.IO
    if (req.io) {
      const tableRoom = `table:${req.restaurant._id}:${order.tableId._id}`;
      req.io.to(tableRoom).emit('order:accepted', {
        orderId: order._id,
        orderNumber: order.orderNumber,
        estimatedTime: order.estimatedTime,
        message: 'Your order has been accepted and is being prepared',
        timestamp: new Date().toISOString(),
      });
    }

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'ORDER_ACCEPTED',
      resource: 'order',
      resourceId: order._id,
      metadata: {
        orderNumber: order.orderNumber,
        tableName: order.tableId.name,
        estimatedTime: order.estimatedTime,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.json({
      message: 'Order accepted successfully',
      order,
    });
  } catch (error) {
    console.error('Accept order error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /orders/:id/reject - Reject order
router.patch('/:id/reject', async (req, res) => {
  try {
    const { reason } = req.body;

    const order = await Order.findOne({
      _id: req.params.id,
      restaurantId: req.restaurant._id,
    }).populate('tableId', 'name');

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.status !== 'pending') {
      return res.status(400).json({ error: 'Order is not pending' });
    }

    // Update order status
    order.status = 'rejected';
    order.rejectReason = reason || 'No reason provided';
    order.statusHistory.push({
      status: 'rejected',
      timestamp: new Date(),
      note: `Rejected: ${order.rejectReason}`,
    });

    await order.save();

    // Notify visitor via Socket.IO
    if (req.io) {
      const tableRoom = `table:${req.restaurant._id}:${order.tableId._id}`;
      req.io.to(tableRoom).emit('order:rejected', {
        orderId: order._id,
        orderNumber: order.orderNumber,
        reason: order.rejectReason,
        message: 'Your order has been rejected',
        timestamp: new Date().toISOString(),
      });
    }

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'ORDER_REJECTED',
      resource: 'order',
      resourceId: order._id,
      metadata: {
        orderNumber: order.orderNumber,
        tableName: order.tableId.name,
        reason: order.rejectReason,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.json({
      message: 'Order rejected successfully',
      order,
    });
  } catch (error) {
    console.error('Reject order error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /orders/:id/status - Update status (in_kitchen → ready → served)
router.patch('/:id/status', async (req, res) => {
  try {
    const { status, note } = req.body;

    if (!['in_kitchen', 'ready', 'served'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const order = await Order.findOne({
      _id: req.params.id,
      restaurantId: req.restaurant._id,
    }).populate('tableId', 'name');

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.status === 'pending' || order.status === 'rejected') {
      return res
        .status(400)
        .json({ error: 'Cannot update status of pending or rejected order' });
    }

    // Update order status
    const previousStatus = order.status;
    order.status = status;
    order.statusHistory.push({
      status,
      timestamp: new Date(),
      note: note || `Status changed from ${previousStatus} to ${status}`,
    });

    // Record actual time when served
    if (status === 'served' && order.statusHistory.length > 1) {
      const acceptedTime = order.statusHistory.find(
        (h) => h.status === 'accepted'
      )?.timestamp;
      if (acceptedTime) {
        order.actualTime = Math.round(
          (new Date() - acceptedTime) / (1000 * 60)
        ); // minutes
      }
    }

    await order.save();

    // Notify visitor via Socket.IO
    if (req.io) {
      const tableRoom = `table:${req.restaurant._id}:${order.tableId._id}`;
      req.io.to(tableRoom).emit('order:statusChanged', {
        orderId: order._id,
        orderNumber: order.orderNumber,
        status,
        message: getStatusMessage(status),
        actualTime: order.actualTime,
        timestamp: new Date().toISOString(),
      });
    }

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'ORDER_STATUS_UPDATED',
      resource: 'order',
      resourceId: order._id,
      metadata: {
        orderNumber: order.orderNumber,
        tableName: order.tableId.name,
        previousStatus,
        newStatus: status,
        actualTime: order.actualTime,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.json({
      message: `Order status updated to ${status}`,
      order,
    });
  } catch (error) {
    console.error('Update order status error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Helper function to get user-friendly status messages
function getStatusMessage(status) {
  const messages = {
    in_kitchen: 'Your order is being prepared in the kitchen',
    ready: 'Your order is ready for pickup/serving',
    served: 'Your order has been served. Enjoy your meal!',
  };
  return messages[status] || 'Order status updated';
}

module.exports = router;
