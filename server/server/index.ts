import express from "express";
import cors from "cors";

const app = express();
app.use(cors());
app.post("/api/ask", (_req, res) => res.status(410).json({ error: "Open Ask Nova in the app." }));
app.post("/api/create-payment-intent", (_req, res) => {
  res.status(410).json({ ok: false, error: "Use the current Nova Shop." });
});
app.get("/health", (_req, res) => res.json({ ok: true }));

const port = Number(process.env.PORT || 5055);
app.listen(port, () => console.log("Nova legacy service listening on", port));
