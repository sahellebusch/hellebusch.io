import { useEffect, useState } from "react";

export function RecordCelebration({
  message,
  onDone,
}: {
  message: string;
  onDone: () => void;
}) {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduceMotion(media.matches);
    const timer = window.setTimeout(onDone, 2800);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  return (
    <div className="workout-celebrate" role="status">
      {!reduceMotion && (
        <div className="workout-confetti" aria-hidden="true">
          {[
            "c1",
            "c2",
            "c3",
            "c4",
            "c5",
            "c6",
            "c7",
            "c8",
            "c9",
            "c10",
            "c11",
            "c12",
            "c13",
            "c14",
            "c15",
            "c16",
            "c17",
            "c18",
            "c19",
            "c20",
            "c21",
            "c22",
            "c23",
            "c24",
          ].map((id, index) => (
            <span key={id} style={{ left: `${(index * 17) % 100}%` }} />
          ))}
        </div>
      )}
      <strong>New record</strong>
      <p>{message}</p>
    </div>
  );
}
