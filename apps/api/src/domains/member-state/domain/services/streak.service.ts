import type { Settings } from "@house/contract";
import { CalendarDomainService } from "./calendar.service";

export class StreakDomainService {
  private readonly calendar = new CalendarDomainService();

  calculatePeptideStreak(
    data: Settings,
    at = new Date(),
  ): { current: number; longest: number } {
    const today = this.calendar.localDate(data.preferences.timeZone, at);
    const dates = [...new Set(data.occurrences.map((row) => row.dueOn))].sort();
    if (!dates.length) return { current: 0, longest: 0 };

    let current = 0;
    let longest = 0;
    let run = 0;

    for (
      let day = dates[0];
      day <= today;
      day = this.calendar.addDays(day, 1)
    ) {
      const due = data.occurrences.filter((row) => row.dueOn === day);
      if (!due.length) continue;
      const complete = due.every((row) => row.status === "done");
      const broken = due.some(
        (row) => row.status === "skipped" || row.status === "missed",
      );
      if (day === today && !complete && !broken) break;
      if (complete) {
        run += 1;
        longest = Math.max(longest, run);
        current = run;
      } else if (broken) {
        run = 0;
        current = 0;
      }
    }

    return { current, longest };
  }
}
