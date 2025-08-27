const express = require('express');
const Order = require('../models/Order');
const Bill = require('../models/Bill');
const MenuItem = require('../models/MenuItem');
const {
  authenticateToken,
  requireOwner,
  getUserRestaurant,
} = require('../middleware/auth');
const router = express.Router();

// Apply authentication middleware to all report routes
router.use(authenticateToken, requireOwner, getUserRestaurant);

// GET /reports - Owner reports (filters: daily/weekly/monthly, date range, table)
router.get('/', async (req, res) => {
  try {
    const { timeframe = 'daily', startDate, endDate, tableId } = req.query;

    // Calculate date range based on timeframe
    let dateRange = {};
    const now = new Date();

    if (startDate && endDate) {
      dateRange = {
        $gte: new Date(startDate),
        $lte: new Date(endDate),
      };
    } else {
      switch (timeframe) {
        case 'daily':
          const startOfDay = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate()
          );
          const endOfDay = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate(),
            23,
            59,
            59
          );
          dateRange = { $gte: startOfDay, $lte: endOfDay };
          break;
        case 'weekly':
          const startOfWeek = new Date(
            now.setDate(now.getDate() - now.getDay())
          );
          const endOfWeek = new Date(
            now.setDate(now.getDate() - now.getDay() + 6)
          );
          dateRange = { $gte: startOfWeek, $lte: endOfWeek };
          break;
        case 'monthly':
          const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
          const endOfMonth = new Date(
            now.getFullYear(),
            now.getMonth() + 1,
            0,
            23,
            59,
            59
          );
          dateRange = { $gte: startOfMonth, $lte: endOfMonth };
          break;
      }
    }

    // Build base query
    const baseQuery = {
      restaurantId: req.restaurant._id,
      createdAt: dateRange,
    };

    if (tableId) {
      baseQuery.tableId = tableId;
    }

    // Get order statistics
    const orderStats = await Order.aggregate([
      { $match: baseQuery },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          totalRevenue: { $sum: '$totalAmount' },
          averageOrderValue: { $avg: '$totalAmount' },
          statusBreakdown: {
            $push: '$status',
          },
        },
      },
    ]);

    // Get status breakdown
    const statusCounts = {};
    if (orderStats.length > 0) {
      orderStats[0].statusBreakdown.forEach((status) => {
        statusCounts[status] = (statusCounts[status] || 0) + 1;
      });
    }

    // Get top selling items
    const topItems = await Order.aggregate([
      { $match: baseQuery },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.menuItemId',
          name: { $first: '$items.name' },
          totalQuantity: { $sum: '$items.qty' },
          totalRevenue: { $sum: { $multiply: ['$items.price', '$items.qty'] } },
        },
      },
      { $sort: { totalQuantity: -1 } },
      { $limit: 10 },
    ]);

    // Get hourly breakdown for today
    const hourlyBreakdown = await Order.aggregate([
      {
        $match: {
          restaurantId: req.restaurant._id,
          createdAt: {
            $gte: new Date(now.getFullYear(), now.getMonth(), now.getDate()),
            $lte: new Date(
              now.getFullYear(),
              now.getMonth(),
              now.getDate(),
              23,
              59,
              59
            ),
          },
        },
      },
      {
        $group: {
          _id: { $hour: '$createdAt' },
          orderCount: { $sum: 1 },
          revenue: { $sum: '$totalAmount' },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    // Get table performance
    const tablePerformance = await Order.aggregate([
      { $match: baseQuery },
      {
        $lookup: {
          from: 'tables',
          localField: 'tableId',
          foreignField: '_id',
          as: 'table',
        },
      },
      { $unwind: '$table' },
      {
        $group: {
          _id: '$tableId',
          tableName: { $first: '$table.name' },
          orderCount: { $sum: 1 },
          totalRevenue: { $sum: '$totalAmount' },
          averageOrderValue: { $avg: '$totalAmount' },
        },
      },
      { $sort: { totalRevenue: -1 } },
    ]);

    // Calculate growth compared to previous period
    const previousPeriodQuery = { ...baseQuery };
    const periodLength = dateRange.$lte - dateRange.$gte;
    previousPeriodQuery.createdAt = {
      $gte: new Date(dateRange.$gte.getTime() - periodLength),
      $lt: dateRange.$gte,
    };

    const previousPeriodStats = await Order.aggregate([
      { $match: previousPeriodQuery },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          totalRevenue: { $sum: '$totalAmount' },
        },
      },
    ]);

    const currentStats = orderStats[0] || {
      totalOrders: 0,
      totalRevenue: 0,
      averageOrderValue: 0,
    };
    const previousStats = previousPeriodStats[0] || {
      totalOrders: 0,
      totalRevenue: 0,
    };

    const orderGrowth =
      previousStats.totalOrders > 0
        ? (
            ((currentStats.totalOrders - previousStats.totalOrders) /
              previousStats.totalOrders) *
            100
          ).toFixed(2)
        : 0;

    const revenueGrowth =
      previousStats.totalRevenue > 0
        ? (
            ((currentStats.totalRevenue - previousStats.totalRevenue) /
              previousStats.totalRevenue) *
            100
          ).toFixed(2)
        : 0;

    res.json({
      summary: {
        totalOrders: currentStats.totalOrders,
        totalRevenue: currentStats.totalRevenue,
        averageOrderValue: currentStats.averageOrderValue,
        orderGrowth: `${orderGrowth}%`,
        revenueGrowth: `${revenueGrowth}%`,
      },
      statusBreakdown: statusCounts,
      topSellingItems: topItems,
      hourlyBreakdown,
      tablePerformance,
      timeframe,
      dateRange: {
        start: dateRange.$gte,
        end: dateRange.$lte,
      },
    });
  } catch (error) {
    console.error('Get reports error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /reports/export - Export reports
router.get('/export', async (req, res) => {
  try {
    const { format = 'csv', startDate, endDate, tableId } = req.query;

    if (!['csv', 'json'].includes(format)) {
      return res.status(400).json({ error: 'Invalid format. Use csv or json' });
    }

    // Build query
    const query = { restaurantId: req.restaurant._id };

    if (startDate && endDate) {
      query.createdAt = {
        $gte: new Date(startDate),
        $lte: new Date(endDate),
      };
    }

    if (tableId) {
      query.tableId = tableId;
    }

    // Get detailed order data
    const orders = await Order.find(query)
      .populate('tableId', 'name')
      .populate('items.menuItemId', 'name category')
      .sort({ createdAt: -1 });

    if (format === 'csv') {
      // Generate CSV
      const csvHeaders = [
        'Order Number',
        'Table',
        'Status',
        'Items',
        'Total Amount',
        'Customer Name',
        'Customer Phone',
        'Created At',
        'Updated At',
      ];

      const csvRows = orders.map((order) => [
        order.orderNumber,
        order.tableId?.name || 'Unknown',
        order.status,
        order.items.map((item) => `${item.name} (${item.qty})`).join('; '),
        order.totalAmount,
        order.customerName || '',
        order.customerPhone || '',
        order.createdAt.toISOString(),
        order.updatedAt.toISOString(),
      ]);

      const csvContent = [csvHeaders, ...csvRows]
        .map((row) => row.map((field) => `"${field}"`).join(','))
        .join('\n');

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="orders-export-${Date.now()}.csv"`
      );
      res.send(csvContent);
    } else {
      // Return JSON
      res.setHeader('Content-Type', 'application/json');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="orders-export-${Date.now()}.json"`
      );
      res.json({
        exportDate: new Date().toISOString(),
        restaurant: req.restaurant.name,
        totalOrders: orders.length,
        orders,
      });
    }
  } catch (error) {
    console.error('Export reports error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
