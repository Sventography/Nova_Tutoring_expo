const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());

const retired = (_request, response) => {
  response.status(410).json({ ok: false, error: "Use the current Nova Shop." });
};

app.post("/create-checkout-session", retired);
app.get(["/health", "/api/health"], (_request, response) => response.json({ ok: true }));

const port = Number(process.env.PORT || 8787);
app.listen(port, () => console.log("Nova legacy service listening on", port));
