const express = require('express');
const Billing = require('../models/Billing');
const Restaurant = require('../models/Restaurant');
const {
  authenticateToken,
  requireOwner,
  getUserRestaurant,
} = require('../middleware/auth');
const { createAuditLog } = require('../services/auditService');
const stripeService = require('../services/stripeService');
const router = express.Router();

// Apply authentication middleware to all billing routes
router.use(authenticateToken, requireOwner, getUserRestaurant);

// POST /billing/payment-method - Add/Update payment method (Stripe setupIntent)
router.post('/payment-method', async (req, res) => {
  try {
    let stripeCustomerId = req.restaurant.stripeCustomerId;

    // Create Stripe customer if doesn't exist
    if (!stripeCustomerId) {
      const customer = await stripeService.createCustomer(
        req.restaurant.owner.email,
        req.restaurant.name
      );

      stripeCustomerId = customer.id;
      req.restaurant.stripeCustomerId = stripeCustomerId;
      await req.restaurant.save();
    }

    // Create setup intent for payment method
    const setupIntent = await stripeService.createSetupIntent(stripeCustomerId);

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'PAYMENT_METHOD_SETUP_INITIATED',
      resource: 'billing',
      metadata: {
        stripeCustomerId,
        setupIntentId: setupIntent.id,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.json({
      clientSecret: setupIntent.client_secret,
      customerId: stripeCustomerId,
      message:
        'Setup intent created. Complete payment method setup on frontend.',
    });
  } catch (error) {
    console.error('Setup payment method error:', error);
    res.status(500).json({ error: 'Failed to setup payment method' });
  }
});

// GET /billing/payment-methods - Get saved payment methods
router.get('/payment-methods', async (req, res) => {
  try {
    if (!req.restaurant.stripeCustomerId) {
      return res.json({ paymentMethods: [] });
    }

    const paymentMethods = await stripeService.getPaymentMethods(
      req.restaurant.stripeCustomerId
    );

    res.json({
      paymentMethods: paymentMethods.data.map((pm) => ({
        id: pm.id,
        type: pm.type,
        card: pm.card
          ? {
              brand: pm.card.brand,
              last4: pm.card.last4,
              expMonth: pm.card.exp_month,
              expYear: pm.card.exp_year,
            }
          : null,
        created: pm.created,
      })),
    });
  } catch (error) {
    console.error('Get payment methods error:', error);
    res.status(500).json({ error: 'Failed to retrieve payment methods' });
  }
});

// GET /billing/invoices - List invoices for my restaurant
router.get('/invoices', async (req, res) => {
  try {
    const { page = 1, limit = 10, status } = req.query;
    const skip = (page - 1) * limit;

    // Build query
    const query = { restaurantId: req.restaurant._id };
    if (status) query.paymentStatus = status;

    // Get billing records
    const billings = await Billing.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Billing.countDocuments(query);

    // Get Stripe invoice details for each billing
    const invoicesWithDetails = await Promise.all(
      billings.map(async (billing) => {
        let stripeInvoice = null;
        if (billing.stripeInvoiceId) {
          try {
            stripeInvoice = await stripeService.getInvoice(
              billing.stripeInvoiceId
            );
          } catch (error) {
            console.error('Failed to get Stripe invoice:', error);
          }
        }

        return {
          _id: billing._id,
          month: billing.month,
          totalOrders: billing.totalOrders,
          amountDue: billing.amountDue,
          currency: billing.currency,
          paymentStatus: billing.paymentStatus,
          isPaid: billing.isPaid,
          paidAt: billing.paidAt,
          dueDate: billing.dueDate,
          invoiceUrl: billing.invoiceUrl,
          createdAt: billing.createdAt,
          stripeInvoice: stripeInvoice
            ? {
                status: stripeInvoice.status,
                hostedInvoiceUrl: stripeInvoice.hosted_invoice_url,
                invoicePdf: stripeInvoice.invoice_pdf,
              }
            : null,
        };
      })
    );

    res.json({
      invoices: invoicesWithDetails,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get invoices error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /billing/invoices/:id - View specific invoice
router.get('/invoices/:id', async (req, res) => {
  try {
    const billing = await Billing.findOne({
      _id: req.params.id,
      restaurantId: req.restaurant._id,
    });

    if (!billing) {
      return res.status(404).json({ error: 'Invoice not found' });
    }

    // Get Stripe invoice details
    let stripeInvoice = null;
    if (billing.stripeInvoiceId) {
      try {
        stripeInvoice = await stripeService.getInvoice(billing.stripeInvoiceId);
      } catch (error) {
        console.error('Failed to get Stripe invoice:', error);
      }
    }

    res.json({
      invoice: {
        _id: billing._id,
        month: billing.month,
        totalOrders: billing.totalOrders,
        amountDue: billing.amountDue,
        currency: billing.currency,
        paymentStatus: billing.paymentStatus,
        isPaid: billing.isPaid,
        paidAt: billing.paidAt,
        dueDate: billing.dueDate,
        invoiceUrl: billing.invoiceUrl,
        notes: billing.notes,
        createdAt: billing.createdAt,
        updatedAt: billing.updatedAt,
        restaurant: {
          name: req.restaurant.name,
          address: req.restaurant.address,
        },
        stripeInvoice: stripeInvoice
          ? {
              status: stripeInvoice.status,
              hostedInvoiceUrl: stripeInvoice.hosted_invoice_url,
              invoicePdf: stripeInvoice.invoice_pdf,
              amountPaid: stripeInvoice.amount_paid,
              amountDue: stripeInvoice.amount_due,
              subtotal: stripeInvoice.subtotal,
              total: stripeInvoice.total,
            }
          : null,
      },
    });
  } catch (error) {
    console.error('Get invoice error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /billing/stats - Billing statistics
router.get('/stats', async (req, res) => {
  try {
    const currentMonth = new Date().toISOString().slice(0, 7); // YYYY-MM format

    // Get current month billing
    const currentBilling = await Billing.findOne({
      restaurantId: req.restaurant._id,
      month: currentMonth,
    });

    // Get total unpaid amount
    const unpaidBillings = await Billing.find({
      restaurantId: req.restaurant._id,
      isPaid: false,
    });

    const totalUnpaid = unpaidBillings.reduce(
      (sum, billing) => sum + billing.amountDue,
      0
    );

    // Get payment history (last 12 months)
    const twelveMonthsAgo = new Date();
    twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);

    const paymentHistory = await Billing.find({
      restaurantId: req.restaurant._id,
      createdAt: { $gte: twelveMonthsAgo },
    }).sort({ month: -1 });

    res.json({
      currentMonth: {
        month: currentMonth,
        billing: currentBilling || null,
      },
      totalUnpaid,
      unpaidInvoicesCount: unpaidBillings.length,
      paymentHistory: paymentHistory.map((billing) => ({
        month: billing.month,
        totalOrders: billing.totalOrders,
        amountDue: billing.amountDue,
        isPaid: billing.isPaid,
        paidAt: billing.paidAt,
        paymentStatus: billing.paymentStatus,
      })),
      hasPaymentMethod: !!req.restaurant.stripeCustomerId,
    });
  } catch (error) {
    console.error('Get billing stats error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
