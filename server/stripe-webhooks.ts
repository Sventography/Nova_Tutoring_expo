import express from "express";
import Stripe from "stripe";

const app = express();
app.post("/stripe/webhook", express.raw({ type: "application/json" }), (request, response) => {
  const key = process.env.STRIPE_SECRET_KEY;
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers["stripe-signature"];
  if (!key || !secret) return response.status(503).json({ error: "Webhook unavailable." });
  if (typeof signature !== "string") return response.status(400).json({ error: "Invalid webhook." });
  try {
    new Stripe(key).webhooks.constructEvent(request.body, signature, secret);
    return response.json({ received: true });
  } catch {
    return response.status(400).json({ error: "Invalid webhook." });
  }
});

app.listen(Number(process.env.PORT || 4002));
