import { Router } from "express";
import {
  deleteHistoryItem,
  getHistoryItem,
  listHistory,
} from "../services/history.js";

export const historyRouter = Router();

historyRouter.get("/", async (_req, res, next) => {
  try {
    const items = await listHistory();
    res.json({ items });
  } catch (error) {
    next(error);
  }
});

historyRouter.get("/:id", async (req, res, next) => {
  try {
    const item = await getHistoryItem(req.params.id);
    if (!item) return res.status(404).json({ error: "Not found" });
    res.json({ item });
  } catch (error) {
    next(error);
  }
});

historyRouter.delete("/:id", async (req, res, next) => {
  try {
    const ok = await deleteHistoryItem(req.params.id);
    res.json({ ok });
  } catch (error) {
    next(error);
  }
});