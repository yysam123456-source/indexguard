-- 0003: switch stored subscription provider to Creem
UPDATE billing_subscriptions SET provider = 'creem' WHERE provider = 'stripe';
