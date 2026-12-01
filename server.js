// Historical checkout host. Existing Stripe deliveries still require a valid
// signature. New purchases and fulfillment belong to the current Nova service.
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const Stripe = require("stripe");

const app = express();
app.use(cors());

const retired = (_request, response) => {
  response.status(410).json({ ok: false, error: "Use the current Nova Shop. Keep any existing receipt for support." });
};

app.get("/api/health", (_request, response) => response.json({ ok: true }));
app.all(["/api/order", "/checkout/start", "/api/fulfill", "/api/debug-env"], retired);
app.get("/checkout/success", (_request, response) => {
  response.type("text").send("Check your purchase in Nova. Keep your receipt if you need support.");
});
app.get("/checkout/cancel", (_request, response) => {
  response.type("text").send("Checkout canceled. You can return to Nova.");
});

app.post("/stripe/webhook", express.raw({ type: "application/json" }), (request, response) => {
  const key = process.env.STRIPE_SECRET_KEY;
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!key || !secret) return response.status(503).json({ error: "Webhook unavailable." });
  try {
    const stripe = new Stripe(key);
    stripe.webhooks.constructEvent(request.body, request.headers["stripe-signature"], secret);
    return response.json({ received: true });
  } catch {
    return response.status(400).json({ error: "Invalid webhook." });
  }
});

const port = Number(process.env.PORT || 8787);
app.listen(port, () => console.log("Nova legacy checkout listening on", port));
