export type Session = {
  id: string;
  date: string;
  pages: number;
  bookId: number | null;
  minutes: number;
  note: string;
};

export type Achievement = {
  id: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
  progress: string;
};

export function getLocalDateString(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return getLocalDateString(dt);
}

export function getPagesByDate(sessions: Session[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const s of sessions) {
    map.set(s.date, (map.get(s.date) ?? 0) + s.pages);
  }
  return map;
}

export function calculateStreaks(
  sessions: Session[],
  dailyMinimum: number,
  todayStr: string
): { currentStreak: number; bestStreak: number } {
  const byDate = getPagesByDate(sessions);
  const qualifyingDates = Array.from(byDate.entries())
    .filter(([, pages]) => pages >= Math.max(1, dailyMinimum))
    .map(([date]) => date)
    .sort();

  if (qualifyingDates.length === 0) {
    return { currentStreak: 0, bestStreak: 0 };
  }

  let bestStreak = 1;
  let running = 1;
  for (let i = 1; i < qualifyingDates.length; i++) {
    if (addDays(qualifyingDates[i - 1], 1) === qualifyingDates[i]) {
      running += 1;
      if (running > bestStreak) bestStreak = running;
    } else {
      running = 1;
    }
  }

  const qualifyingSet = new Set(qualifyingDates);
  let cursor = qualifyingSet.has(todayStr) ? todayStr : addDays(todayStr, -1);
  let currentStreak = 0;
  while (qualifyingSet.has(cursor)) {
    currentStreak += 1;
    cursor = addDays(cursor, -1);
  }

  return { currentStreak, bestStreak };
}

export function getLast7DaysData(sessions: Session[], todayStr: string) {
  const byDate = getPagesByDate(sessions);
  const result = [];
  for (let i = 6; i >= 0; i--) {
    const dateStr = addDays(todayStr, -i);
    const [y, m, d] = dateStr.split("-").map(Number);
    const label = new Date(y, m - 1, d).toLocaleDateString("ka-GE", {
      day: "numeric",
      month: "short",
    });
    result.push({
      date: dateStr,
      label,
      pages: byDate.get(dateStr) ?? 0,
    });
  }
  return result;
}

const GEORGIAN_MONTHS = [
  "იან", "თებ", "მარ", "აპრ", "მაი", "ივნ",
  "ივლ", "აგვ", "სექ", "ოქტ", "ნოე", "დეკ",
];

export function getMonthlyData(sessions: Session[], year = 2027) {
  const totals = new Array(12).fill(0);
  for (const s of sessions) {
    const [y, m] = s.date.split("-").map(Number);
    if (y === year && m >= 1 && m <= 12) {
      totals[m - 1] += s.pages;
    }
  }
  return GEORGIAN_MONTHS.map((month, idx) => ({
    month,
    pages: totals[idx],
  }));
}

export function buildAchievements(
  totalRead: number,
  completedBooks: number,
  totalSessions: number,
  bestStreak: number
): Achievement[] {
  return [
    {
      id: "first-session",
      title: "პირველი ნაბიჯი",
      description: "დაამატე პირველი კითხვის ჩანაწერი",
      icon: "✦",
      unlocked: totalSessions >= 1,
      progress: `${Math.min(totalSessions, 1)} / 1`,
    },
    {
      id: "pages-500",
      title: "500 გვერდი",
      description: "წაიკითხე ჯამში 500 გვერდი",
      icon: "▤",
      unlocked: totalRead >= 500,
      progress: `${Math.min(totalRead, 500)} / 500`,
    },
    {
      id: "pages-1000",
      title: "1,000 გვერდი",
      description: "წაიკითხე ჯამში 1,000 გვერდი",
      icon: "★",
      unlocked: totalRead >= 1000,
      progress: `${Math.min(totalRead, 1000)} / 1000`,
    },
    {
      id: "pages-5000",
      title: "ნახევარი გზა",
      description: "წაიკითხე 5,250 გვერდი (მიზნის 50%)",
      icon: "◈",
      unlocked: totalRead >= 5250,
      progress: `${Math.min(totalRead, 5250)} / 5250`,
    },
    {
      id: "first-book",
      title: "პირველი წიგნი",
      description: "დაასრულე სიიდან 1 წიგნი",
      icon: "♛",
      unlocked: completedBooks >= 1,
      progress: `${Math.min(completedBooks, 1)} / 1`,
    },
    {
      id: "streak-7",
      title: "7-დღიანი სტრიქი",
      description: "შეასრულე დღიური მინიმუმი 7 დღე ზედიზედ",
      icon: "🔥",
      unlocked: bestStreak >= 7,
      progress: `${Math.min(bestStreak, 7)} / 7`,
    },
    {
      id: "streak-30",
      title: "30-დღიანი სტრიქი",
      description: "შეასრულე დღიური მინიმუმი 30 დღე ზედიზედ",
      icon: "⚡",
      unlocked: bestStreak >= 30,
      progress: `${Math.min(bestStreak, 30)} / 30`,
    },
    {
      id: "goal-complete",
      title: "2027 ჩემპიონი",
      description: "შეასრულე 10,500 გვერდის წლიური მიზანი",
      icon: "🏆",
      unlocked: totalRead >= 10500,
      progress: `${Math.min(totalRead, 10500)} / 10500`,
    },
  ];
}

export type HeatmapDay = {
  date: string;
  pages: number;
  level: 0 | 1 | 2 | 3 | 4;
};

export function getYearHeatmapData(
  sessions: Session[],
  dailyMinimum: number,
  year = 2027
): HeatmapDay[] {
  const byDate = getPagesByDate(sessions);
  const min = Math.max(1, dailyMinimum);
  const result: HeatmapDay[] = [];

  const cursor = new Date(year, 0, 1);
  while (cursor.getFullYear() === year) {
    const dateStr = getLocalDateString(cursor);
    const pages = byDate.get(dateStr) ?? 0;

    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (pages > 0 && pages < min) level = 1;
    else if (pages >= min && pages < min * 1.5) level = 2;
    else if (pages >= min * 1.5 && pages < min * 2.5) level = 3;
    else if (pages >= min * 2.5) level = 4;

    result.push({ date: dateStr, pages, level });
    cursor.setDate(cursor.getDate() + 1);
  }

  return result;
}