/**
 * Stripe Configuration — Price mapping, checkout sessions, webhook handling.
 * Products and prices are created in Stripe Dashboard.
 * This module maps Stripe IDs to our tier system.
 */
import Stripe from 'stripe';
import db from './db.js';
import { updateAccountTier, updateAccountStripe, getAccountById } from './auth.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder');
const SITE_URL = process.env.SITE_URL || 'https://origin.rootz.global';

// ============================================================
// Stripe Price IDs — set these after creating products in Stripe Dashboard
// For now, we'll create them programmatically on first run
// ============================================================
let STRIPE_PRICES = {};
let PRICE_TO_TIER = {};

// Tier definitions for creating Stripe products
const TIER_DEFS = [
  // Research tiers
  { tier: 'pro', name: 'Origin Pro', monthly: 2000, annual: 20000 },           // $20/mo, $200/yr
  { tier: 'analyst', name: 'Origin Analyst', monthly: 10000, annual: 100000 },  // $100/mo, $1000/yr (TBD)
  { tier: 'full_access', name: 'Origin Full Access Research', monthly: 50000, annual: 500000 }, // $500/mo, $5000/yr
  // IR company tiers
  { tier: 'essential', name: 'IR for AI — Essential', monthly: 50000, annual: 500000 },       // $500/mo, $5000/yr
  { tier: 'professional', name: 'IR for AI — Professional', monthly: 100000, annual: 1000000 }, // $1000/mo, $10000/yr
  { tier: 'enterprise', name: 'IR for AI — Enterprise', monthly: 250000, annual: 2500000 },    // $2500/mo, $25000/yr
];

// ============================================================
// Initialize Stripe products and prices
// Creates them if they don't exist, loads IDs if they do
// ============================================================
export async function initStripeProducts() {
  console.log('  Initializing Stripe products...');

  for (const def of TIER_DEFS) {
    try {
      // Search for existing product by metadata
      const products = await stripe.products.search({ query: `metadata['origin_tier']:'${def.tier}'` });

      let product;
      if (products.data.length > 0) {
        product = products.data[0];
      } else {
        // Create product
        product = await stripe.products.create({
          name: def.name,
          metadata: { origin_tier: def.tier },
        });
        console.log(`    Created product: ${def.name} (${product.id})`);
      }

      // Find or create monthly price
      const prices = await stripe.prices.list({ product: product.id, active: true });
      let monthlyPrice = prices.data.find(p => p.recurring?.interval === 'month');
      let annualPrice = prices.data.find(p => p.recurring?.interval === 'year');

      if (!monthlyPrice) {
        monthlyPrice = await stripe.prices.create({
          product: product.id,
          unit_amount: def.monthly,
          currency: 'usd',
          recurring: { interval: 'month' },
          metadata: { origin_tier: def.tier, billing: 'monthly' },
        });
        console.log(`    Created monthly price: $${def.monthly / 100}/mo (${monthlyPrice.id})`);
      }

      if (!annualPrice) {
        annualPrice = await stripe.prices.create({
          product: product.id,
          unit_amount: def.annual,
          currency: 'usd',
          recurring: { interval: 'year' },
          metadata: { origin_tier: def.tier, billing: 'annual' },
        });
        console.log(`    Created annual price: $${def.annual / 100}/yr (${annualPrice.id})`);
      }

      STRIPE_PRICES[`${def.tier}_monthly`] = monthlyPrice.id;
      STRIPE_PRICES[`${def.tier}_annual`] = annualPrice.id;
      PRICE_TO_TIER[monthlyPrice.id] = def.tier;
      PRICE_TO_TIER[annualPrice.id] = def.tier;
    } catch (e) {
      console.log(`    Error with ${def.tier}: ${e.message}`);
    }
  }

  console.log(`  Stripe: ${Object.keys(STRIPE_PRICES).length} prices loaded`);
}

// ============================================================
// Create Checkout Session
// ============================================================
export async function createCheckoutSession(account, tierKey, billing = 'monthly') {
  const priceId = STRIPE_PRICES[`${tierKey}_${billing}`];
  if (!priceId) throw new Error(`No Stripe price for ${tierKey}_${billing}`);

  // Get or create Stripe customer
  let customerId = account.stripe_customer_id;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: account.email,
      name: account.name || account.email,
      metadata: { origin_account_id: account.id, account_type: account.account_type },
    });
    customerId = customer.id;
    updateAccountStripe(account.id, customerId, 'none', null);
  }

  const sessionOpts = {
    customer: customerId,
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${SITE_URL}/api/stripe/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${SITE_URL}/pricing`,
    client_reference_id: account.id,
    metadata: { origin_tier: tierKey, account_type: account.account_type },
    subscription_data: {
      metadata: { origin_account_id: account.id, origin_tier: tierKey },
    },
  };

  // 30-day free trial for IR company tiers
  if (['essential', 'professional', 'enterprise'].includes(tierKey)) {
    sessionOpts.subscription_data.trial_period_days = 30;
  }

  const session = await stripe.checkout.sessions.create(sessionOpts);

  return session;
}

// ============================================================
// Create Customer Portal Session
// ============================================================
export async function createPortalSession(stripeCustomerId) {
  const session = await stripe.billingPortal.sessions.create({
    customer: stripeCustomerId,
    return_url: `${SITE_URL}/dashboard`,
  });
  return session;
}

// ============================================================
// Webhook Handler
// ============================================================
export async function handleStripeWebhook(event) {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object;
      const accountId = session.client_reference_id;
      const tier = session.metadata?.origin_tier;
      if (accountId && tier) {
        updateAccountTier(accountId, tier);
        updateAccountStripe(accountId, session.customer, 'active', null);
        console.log(`  Stripe: ${accountId} subscribed to ${tier}`);
      }
      break;
    }

    case 'customer.subscription.created':
    case 'customer.subscription.updated': {
      const sub = event.data.object;
      const tier = sub.metadata?.origin_tier || PRICE_TO_TIER[sub.items?.data?.[0]?.price?.id];
      const accountId = sub.metadata?.origin_account_id;

      if (accountId) {
        // Update subscription record
        db.prepare(`
          INSERT OR REPLACE INTO subscriptions
          (id, account_id, stripe_customer_id, stripe_price_id, tier, billing_period, status,
           current_period_start, current_period_end, cancel_at, canceled_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime(?))
        `).run(
          sub.id, accountId, sub.customer,
          sub.items?.data?.[0]?.price?.id || '',
          tier || 'unknown',
          sub.items?.data?.[0]?.price?.recurring?.interval || 'month',
          sub.status, // active, past_due, canceled, etc.
          sub.current_period_start ? new Date(sub.current_period_start * 1000).toISOString() : new Date().toISOString(),
          sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : new Date().toISOString(),
          sub.cancel_at ? new Date(sub.cancel_at * 1000).toISOString() : null,
          sub.canceled_at ? new Date(sub.canceled_at * 1000).toISOString() : null,
          new Date().toISOString()
        );

        // Update account tier based on subscription status
        if (sub.status === 'active' || sub.status === 'trialing') {
          if (tier) updateAccountTier(accountId, tier);
          updateAccountStripe(accountId, sub.customer, sub.status,
            sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : new Date().toISOString());
        } else if (sub.status === 'canceled' || sub.status === 'unpaid') {
          updateAccountTier(accountId, 'free');
          updateAccountStripe(accountId, sub.customer, sub.status, null);
        } else {
          updateAccountStripe(accountId, sub.customer, sub.status, null);
        }
        console.log(`  Stripe: subscription ${sub.id} status=${sub.status} tier=${tier}`);
      }
      break;
    }

    case 'customer.subscription.deleted': {
      const sub = event.data.object;
      const accountId = sub.metadata?.origin_account_id;
      if (accountId) {
        updateAccountTier(accountId, 'free');
        updateAccountStripe(accountId, sub.customer, 'canceled', null);
        db.prepare("UPDATE subscriptions SET status = 'canceled', canceled_at = datetime(?), updated_at = datetime(?) WHERE id = ?")
          .run(new Date().toISOString(), new Date().toISOString(), sub.id);
        console.log(`  Stripe: subscription deleted for ${accountId}`);
      }
      break;
    }

    case 'invoice.payment_failed': {
      const invoice = event.data.object;
      const subId = invoice.subscription;
      if (subId) {
        db.prepare("UPDATE subscriptions SET status = 'past_due', updated_at = datetime(?) WHERE id = ?")
          .run(new Date().toISOString(), subId);
        // Find account and update status
        const sub = db.prepare('SELECT account_id FROM subscriptions WHERE id = ?').get(subId);
        if (sub) {
          updateAccountStripe(sub.account_id, invoice.customer, 'past_due', null);
        }
        console.log(`  Stripe: payment failed for subscription ${subId}`);
      }
      break;
    }

    default:
      console.log(`  Stripe: unhandled event type ${event.type}`);
  }
}

// Verify webhook signature
export function verifyWebhookSignature(body, signature) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new Error('STRIPE_WEBHOOK_SECRET not configured');
  return stripe.webhooks.constructEvent(body, signature, secret);
}

export { stripe, STRIPE_PRICES, PRICE_TO_TIER };
