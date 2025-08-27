const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

const createCustomer = async (email, name) => {
  try {
    const customer = await stripe.customers.create({
      email,
      name,
      description: `Restaurant customer: ${name}`
    });
    return customer;
  } catch (error) {
    console.error('Stripe create customer error:', error);
    throw error;
  }
};

const createSetupIntent = async (customerId) => {
  try {
    const setupIntent = await stripe.setupIntents.create({
      customer: customerId,
      payment_method_types: ['card'],
      usage: 'off_session'
    });
    return setupIntent;
  } catch (error) {
    console.error('Stripe create setup intent error:', error);
    throw error;
  }
};

const createInvoice = async ({ customerId, amount, currency = 'inr', description }) => {
  try {
    // Create invoice item
    await stripe.invoiceItems.create({
      customer: customerId,
      amount,
      currency,
      description
    });

    // Create invoice
    const invoice = await stripe.invoices.create({
      customer: customerId,
      collection_method: 'charge_automatically',
      auto_advance: true,
      description
    });

    return invoice;
  } catch (error) {
    console.error('Stripe create invoice error:', error);
    throw error;
  }
};

const sendInvoice = async (invoiceId) => {
  try {
    const invoice = await stripe.invoices.sendInvoice(invoiceId);
    return invoice;
  } catch (error) {
    console.error('Stripe send invoice error:', error);
    throw error;
  }
};

const getPaymentMethods = async (customerId) => {
  try {
    const paymentMethods = await stripe.paymentMethods.list({
      customer: customerId,
      type: 'card'
    });
    return paymentMethods;
  } catch (error) {
    console.error('Stripe get payment methods error:', error);
    throw error;
  }
};

const getInvoice = async (invoiceId) => {
  try {
    const invoice = await stripe.invoices.retrieve(invoiceId);
    return invoice;
  } catch (error) {
    console.error('Stripe get invoice error:', error);
    throw error;
  }
};

const listInvoices = async (customerId, limit = 10) => {
  try {
    const invoices = await stripe.invoices.list({
      customer: customerId,
      limit
    });
    return invoices;
  } catch (error) {
    console.error('Stripe list invoices error:', error);
    throw error;
  }
};

module.exports = {
  createCustomer,
  createSetupIntent,
  createInvoice,
  sendInvoice,
  getPaymentMethods,
  getInvoice,
  listInvoices
};