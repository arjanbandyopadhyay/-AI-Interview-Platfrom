// server/controllers/rating.controller.js
import mongoose from "mongoose";
import Rating from "../models/rating.model.js";

const MAX_COMMENT = 300;
const SUMMARY_TTL_MS = 60 * 1000;
let summaryCache = { at: 0, data: null };

export const submitRating = async (req, res) => {
  try {
    const userId = req.userId || req.user?._id || req.user?.id;
    if (!userId) return res.status(401).json({ message: "Please log in" });

    const { interviewId } = req.body || {};
    const rating = Number(req.body?.rating);
    const comment =
      typeof req.body?.comment === "string" ? req.body.comment.trim().slice(0, MAX_COMMENT) : "";

    if (typeof interviewId !== "string" || !mongoose.isValidObjectId(interviewId)) {
      return res.status(400).json({ message: "Invalid interview" });
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ message: "Rating must be a whole number from 1 to 5" });
    }

    const Interview = mongoose.models.Interview;
    if (Interview) {
      const doc = await Interview.findById(interviewId).lean();
      const owner = doc && (doc.userId ?? doc.user ?? doc.owner);
      if (!doc || (owner && String(owner) !== String(userId))) {
        return res.status(404).json({ message: "Interview not found" });
      }
    } else {
      console.warn('Rating: no mongoose model named "Interview" found, skipping the ownership check');
    }

    try {
      await Rating.create({ user: userId, interview: interviewId, rating, comment });
    } catch (err) {
      if (err?.code === 11000) {
        return res.status(409).json({ message: "This interview has already been rated" });
      }
      throw err;
    }

    summaryCache = { at: 0, data: null }; 
    return res.status(201).json({ message: "Thanks for your feedback" });
  } catch (err) {
    console.error("Rating error:", err.message);
    return res.status(500).json({ message: "Could not save your rating" });
  }
};


export const getRatingSummary = async (req, res) => {
  try {
    res.set("Cache-Control", "public, max-age=60");

    const now = Date.now();
    if (summaryCache.data && now - summaryCache.at < SUMMARY_TTL_MS) {
      return res.json(summaryCache.data);
    }

    const [row] = await Rating.aggregate([
      { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
    ]);
    const data = {
      average: row ? Math.round(row.average * 10) / 10 : 0,
      count: row ? row.count : 0,
    };
    summaryCache = { at: now, data };
    return res.json(data);
  } catch (err) {
    console.error("Rating summary error:", err.message);
    return res.status(500).json({ message: "Could not load ratings" });
  }
};
