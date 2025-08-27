const express = require('express');
const MenuItem = require('../models/MenuItem');
const Order = require('../models/Order');
const Restaurant = require('../models/Restaurant');
const Table = require('../models/Table');
const router = express.Router();

// GET /visitor/menu/:restaurantId/:tableId - Fetch menu (only available items)
router.get('/menu/:restaurantId/:tableId', async (req, res) => {
  try {
    const { restaurantId, tableId } = req.params;

    // Verify restaurant exists and is approved
    const restaurant = await Restaurant.findOne({
      _id: restaurantId,
      status: 'approved',
    });

    if (!restaurant) {
      return res
        .status(404)
        .json({ error: 'Restaurant not found or not available' });
    }

    // Verify table exists and is active
    const table = await Table.findOne({
      _id: tableId,
      restaurantId,
      status: 'active',
    });

    if (!table) {
      return res
        .status(404)
        .json({ error: 'Table not found or not available' });
    }

    // Get available menu items
    const menuItems = await MenuItem.find({
      restaurantId,
      availability: true,
    }).sort({ category: 1, name: 1 });

    // Group items by category
    const menuByCategory = {};
    menuItems.forEach((item) => {
      const category = item.category || 'General';
      if (!menuByCategory[category]) {
        menuByCategory[category] = [];
      }
      menuByCategory[category].push({
        _id: item._id,
        name: item.name,
        price: item.price,
        description: item.description,
        image: item.image,
        tags: item.tags,
        preparationTime: item.preparationTime,
        isVegetarian: item.isVegetarian,
        isVegan: item.isVegan,
        isGlutenFree: item.isGlutenFree,
        stock: item.stock,
      });
    });

    res.json({
      restaurant: {
        _id: restaurant._id,
        name: restaurant.name,
        address: restaurant.address,
        timings: restaurant.timings,
        cuisine: restaurant.cuisine,
        description: restaurant.description,
      },
      table: {
        _id: table._id,
        name: table.name,
        capacity: table.capacity,
      },
      menu: menuByCategory,
      categories: Object.keys(menuByCategory).sort(),
      settings: restaurant.settings,
    });
  } catch (error) {
    console.error('Get visitor menu error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /visitor/cart/checkout - Place order (redirects to /orders)
router.post('/cart/checkout', async (req, res) => {
  try {
    const {
      restaurantId,
      tableId,
      items,
      customerName,
      customerPhone,
      visitorSessionId,
    } = req.body;

    // Validate required fields
    if (
      !restaurantId ||
      !tableId ||
      !items ||
      !Array.isArray(items) ||
      items.length === 0
    ) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Verify restaurant exists and is approved
    const restaurant = await Restaurant.findOne({
      _id: restaurantId,
      status: 'approved',
    });

    if (!restaurant) {
      return res
        .status(404)
        .json({ error: 'Restaurant not found or not available' });
    }

    // Check if restaurant accepts orders
    if (!restaurant.settings?.acceptOrders) {
      return res
        .status(400)
        .json({ error: 'Restaurant is not accepting orders at the moment' });
    }

    // Verify table exists and is active
    const table = await Table.findOne({
      _id: tableId,
      restaurantId,
      status: 'active',
    });

    if (!table) {
      return res
        .status(404)
        .json({ error: 'Table not found or not available' });
    }

    // Validate items format
    for (const item of items) {
      if (!item.menuItemId || !item.qty || item.qty < 1) {
        return res.status(400).json({ error: 'Invalid item format' });
      }
    }

    // Forward to order creation endpoint
    const orderData = {
      restaurantId,
      tableId,
      items,
      customerName,
      customerPhone,
      visitorSessionId,
    };

    // Make internal request to create order
    req.body = orderData;
    req.validatedData = orderData;

    // Import and call order creation logic
    const orderRoutes = require('./orderRoutes');

    // Create a mock response object to capture the order creation result
    let orderResult = null;
    let statusCode = 200;

    const mockRes = {
      status: (code) => {
        statusCode = code;
        return mockRes;
      },
      json: (data) => {
        orderResult = data;
        return mockRes;
      },
    };

    // This is a simplified approach - in a real implementation, you might want to
    // extract the order creation logic into a service function
    try {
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
            note: 'Order placed via visitor checkout',
          },
        ],
      });

      await order.save();

      res.status(201).json({
        message: 'Order placed successfully',
        order: {
          _id: order._id,
          orderNumber: order.orderNumber,
          status: order.status,
          totalAmount: order.totalAmount,
          estimatedTime: 20, // Default 20 minutes
        },
        redirectUrl: `/visitor/orders/${order._id}`,
      });
    } catch (error) {
      console.error('Visitor checkout error:', error);
      res.status(500).json({ error: 'Failed to place order' });
    }
  } catch (error) {
    console.error('Visitor checkout error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /visitor/orders/:id - Track my order (status, bill summary)
router.get('/orders/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { sessionId } = req.query;

    // Find order
    const order = await Order.findById(id)
      .populate('restaurantId', 'name address timings')
      .populate('tableId', 'name')
      .populate('items.menuItemId', 'name category');

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    // Optional: Verify session ID for security
    if (
      sessionId &&
      order.visitorSessionId &&
      order.visitorSessionId !== sessionId
    ) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Calculate estimated completion time
    let estimatedCompletionTime = null;
    if (order.status === 'accepted' && order.estimatedTime) {
      const acceptedTime = order.statusHistory.find(
        (h) => h.status === 'accepted'
      )?.timestamp;
      if (acceptedTime) {
        estimatedCompletionTime = new Date(
          acceptedTime.getTime() + order.estimatedTime * 60 * 1000
        );
      }
    }

    res.json({
      order: {
        _id: order._id,
        orderNumber: order.orderNumber,
        status: order.status,
        items: order.items.map((item) => ({
          name: item.name,
          price: item.price,
          qty: item.qty,
          specialInstructions: item.specialInstructions,
          category: item.menuItemId?.category,
        })),
        totalAmount: order.totalAmount,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        estimatedTime: order.estimatedTime,
        actualTime: order.actualTime,
        estimatedCompletionTime,
        rejectReason: order.rejectReason,
        statusHistory: order.statusHistory,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
      },
      restaurant: {
        name: order.restaurantId.name,
        address: order.restaurantId.address,
        timings: order.restaurantId.timings,
      },
      table: {
        name: order.tableId.name,
      },
      statusMessages: {
        pending: 'Your order has been placed and is waiting for confirmation',
        accepted: 'Your order has been accepted and is being prepared',
        rejected: 'Your order has been rejected',
        in_kitchen: 'Your order is being prepared in the kitchen',
        ready: 'Your order is ready for pickup/serving',
        served: 'Your order has been served. Enjoy your meal!',
      },
    });
  } catch (error) {
    console.error('Get visitor order error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /visitor/restaurant/:id - Get restaurant info (for QR code landing)
router.get('/restaurant/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const restaurant = await Restaurant.findOne({
      _id: id,
      status: 'approved',
    });

    if (!restaurant) {
      return res
        .status(404)
        .json({ error: 'Restaurant not found or not available' });
    }

    res.json({
      restaurant: {
        _id: restaurant._id,
        name: restaurant.name,
        address: restaurant.address,
        timings: restaurant.timings,
        cuisine: restaurant.cuisine,
        description: restaurant.description,
        logo: restaurant.logo,
        phone: restaurant.phone,
        socialLinks: restaurant.socialLinks,
        settings: restaurant.settings,
      },
    });
  } catch (error) {
    console.error('Get visitor restaurant error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
