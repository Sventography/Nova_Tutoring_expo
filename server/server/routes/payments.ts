import { Router } from "express";

const router = Router();
router.post(["/intent", "/checkout"], (_req, res) => {
  res.status(410).json({ ok: false, error: "Use the current Nova Shop." });
});

export default router;
