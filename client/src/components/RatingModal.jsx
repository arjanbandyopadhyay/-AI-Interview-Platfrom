
import { useState } from "react";
import axios from "axios";
import { FaStar } from "react-icons/fa";
import { ServerUrl } from "../App";

const LABELS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

function RatingModal({ interviewId, onDone }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const shown = hover || rating;

  const submit = async () => {
    if (!rating || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      await axios.post(
        ServerUrl + "/api/rating",
        { interviewId, rating, comment: comment.trim() },
        { withCredentials: true }
      );
      onDone();
    } catch (err) {
      if (err?.response?.status === 409) {
        onDone(); // already rated, nothing more to do
        return;
      }
      setError(err?.response?.data?.message || "Could not save your rating. You can try again or skip.");
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rating-title"
    >
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-6 sm:p-8">
        <h3 id="rating-title" className="text-xl font-bold text-gray-800 text-center">
          How was your interview?
        </h3>
        <p className="mt-1 text-sm text-gray-500 text-center">
          Your rating helps us make the experience better.
        </p>

        <div
          className="mt-6 flex justify-center gap-2"
          onMouseLeave={() => setHover(0)}
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={`${n} star${n > 1 ? "s" : ""}`}
              aria-pressed={rating === n}
              onMouseEnter={() => setHover(n)}
              onFocus={() => setHover(n)}
              onBlur={() => setHover(0)}
              onClick={() => setRating(n)}
              className="p-1 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <FaStar
                size={36}
                className={n <= shown ? "text-amber-400" : "text-gray-300"}
              />
            </button>
          ))}
        </div>
        <p className="mt-2 h-5 text-center text-sm font-medium text-emerald-700">
          {LABELS[shown]}
        </p>

        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={300}
          placeholder="Anything you'd like to tell us? (optional)"
          className="mt-4 w-full h-24 resize-none rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-800 outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <p className="text-right text-xs text-gray-400">{comment.length}/300</p>

        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={onDone}
            disabled={submitting}
            className="flex-1 py-2.5 rounded-xl border border-gray-300 text-gray-700 font-semibold hover:bg-gray-50 transition disabled:opacity-50"
          >
            Skip
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!rating || submitting}
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 text-white font-semibold hover:opacity-90 transition disabled:bg-gray-300 disabled:from-gray-300 disabled:to-gray-300 disabled:cursor-not-allowed"
          >
            {submitting ? "Saving..." : "Submit"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default RatingModal;
