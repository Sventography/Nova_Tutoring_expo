import { Router } from "express";

const router = Router();
router.post("/ask", (_req, res) => res.status(410).json({ error: "Open Ask Nova in the app." }));
export default router;
