import { useEffect, useState } from "react";
import { toast } from "sonner";

const CONFETTI = [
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
];

export function celebrateRecord(message: string) {
  toast.success("New record", {
    description: message,
    duration: 4000,
  });
}

export function RecordConfetti({ burst }: { burst: number }) {
  const [visible, setVisible] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    if (burst === 0) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduceMotion(media.matches);
    if (media.matches) return;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 1600);
    return () => window.clearTimeout(timer);
  }, [burst]);

  if (!visible || reduceMotion) return null;
  return (
    <div className="workout-confetti" aria-hidden="true">
      {CONFETTI.map((id, index) => (
        <span
          key={`${burst}-${id}`}
          style={{ left: `${(index * 17) % 100}%` }}
        />
      ))}
    </div>
  );
}
