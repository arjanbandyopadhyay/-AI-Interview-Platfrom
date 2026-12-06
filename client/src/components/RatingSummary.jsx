// client/src/components/RatingSummary.jsx
import { useEffect, useState } from "react";
import axios from "axios";
import { FaStar } from "react-icons/fa";
import { ServerUrl } from "../App";

const Stars = () => (
  <>
    {[0, 1, 2, 3, 4].map((i) => (
      <FaStar key={i} size={18} className="shrink-0" />
    ))}
  </>
);

function RatingSummary({ className = "" }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let cancelled = false;
    axios
      .get(ServerUrl + "/api/rating/summary")
      .then((res) => {
        if (!cancelled) setData(res.data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data || !data.count) return null;

  const pct = Math.max(0, Math.min(100, (data.average / 5) * 100));

  return (
    <div
      className={`inline-flex items-center gap-2 ${className}`}
      aria-label={`Average rating ${data.average} out of 5 from ${data.count} ratings`}
    >
      <div className="relative inline-flex text-gray-300">
        <Stars />
        <div
          className="absolute inset-y-0 left-0 flex overflow-hidden text-amber-400"
          style={{ width: `${pct}%` }}
        >
          <Stars />
        </div>
      </div>
      <span className="text-sm font-semibold text-gray-800">{data.average.toFixed(1)}</span>
      <span className="text-sm text-gray-500">
        ({data.count} {data.count === 1 ? "rating" : "ratings"})
      </span>
    </div>
  );
}

export default RatingSummary;
