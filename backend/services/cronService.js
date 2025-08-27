const cron = require('cron');
const Order = require('../models/Order');
const Restaurant = require('../models/Restaurant');
const Billing = require('../models/Billing');
const stripeService = require('./stripeService');

// Monthly billing job - runs on the 1st of every month at 2 AM
const monthlyBillingJob = new cron.CronJob('0 2 1 * *', async () => {
  console.log('Running monthly billing job...');
  
  try {
    const previousMonth = new Date();
    previousMonth.setMonth(previousMonth.getMonth() - 1);
    const monthKey = `${previousMonth.getFullYear()}-${String(previousMonth.getMonth() + 1).padStart(2, '0')}`;
    
    // Get all approved restaurants
    const restaurants = await Restaurant.find({ status: 'approved', stripeCustomerId: { $exists: true } });
    
    for (const restaurant of restaurants) {
      // Count completed orders for the previous month
      const startOfMonth = new Date(previousMonth.getFullYear(), previousMonth.getMonth(), 1);
      const endOfMonth = new Date(previousMonth.getFullYear(), previousMonth.getMonth() + 1, 0, 23, 59, 59);
      
      const totalOrders = await Order.countDocuments({
        restaurantId: restaurant._id,
        status: 'served',
        createdAt: {
          $gte: startOfMonth,
          $lte: endOfMonth
        }
      });
      
      if (totalOrders === 0) {
        console.log(`No orders for restaurant ${restaurant.name} in ${monthKey}`);
        continue;
      }
      
      // Check if billing already exists
      const existingBilling = await Billing.findOne({
        restaurantId: restaurant._id,
        month: monthKey
      });
      
      if (existingBilling) {
        console.log(`Billing already exists for restaurant ${restaurant.name} for ${monthKey}`);
        continue;
      }
      
      // Calculate amount (₹1 per order)
      const amountDue = totalOrders * 1; // ₹1 per order
      
      try {
        // Create Stripe invoice
        const invoice = await stripeService.createInvoice({
          customerId: restaurant.stripeCustomerId,
          amount: amountDue * 100, // Convert to paisa for Stripe
          currency: 'inr',
          description: `Monthly billing for ${totalOrders} orders - ${monthKey}`
        });
        
        // Create billing record
        const billing = new Billing({
          restaurantId: restaurant._id,
          stripeCustomerId: restaurant.stripeCustomerId,
          month: monthKey,
          totalOrders,
          amountDue,
          stripeInvoiceId: invoice.id,
          invoiceUrl: invoice.hosted_invoice_url,
          dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 days from now
        });
        
        await billing.save();
        
        console.log(`Created billing for restaurant ${restaurant.name}: ₹${amountDue} for ${totalOrders} orders`);
        
        // Send the invoice (Stripe will handle email)
        await stripeService.sendInvoice(invoice.id);
        
      } catch (stripeError) {
        console.error(`Failed to create billing for restaurant ${restaurant.name}:`, stripeError);
      }
    }
    
    console.log('Monthly billing job completed');
  } catch (error) {
    console.error('Monthly billing job error:', error);
  }
});

// Daily cleanup job - runs every day at 3 AM
const dailyCleanupJob = new cron.CronJob('0 3 * * *', async () => {
  console.log('Running daily cleanup job...');
  
  try {
    // Clean up old audit logs (older than 6 months)
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
    
    const deletedLogs = await AuditLog.deleteMany({
      createdAt: { $lt: sixMonthsAgo },
      severity: { $in: ['low', 'medium'] } // Keep high and critical logs
    });
    
    console.log(`Cleaned up ${deletedLogs.deletedCount} old audit logs`);
    
  } catch (error) {
    console.error('Daily cleanup job error:', error);
  }
});

const startAllJobs = () => {
  if (process.env.NODE_ENV !== 'development') {
    monthlyBillingJob.start();
    console.log('Monthly billing job started');
  }
  
  dailyCleanupJob.start();
  console.log('Daily cleanup job started');
};

const stopAllJobs = () => {
  monthlyBillingJob.stop();
  dailyCleanupJob.stop();
  console.log('All cron jobs stopped');
};

module.exports = {
  startAllJobs,
  stopAllJobs,
  monthlyBillingJob,
  dailyCleanupJob
};