import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { type Book, initialBooks } from "./data/books";
import { isSupabaseConfigured, supabase } from "./lib/supabase";
import {
  type Session,
  buildAchievements,
  calculateStreaks,
  getLast7DaysData,
  getLocalDateString,
  getMonthlyData,
  getYearHeatmapData,
} from "./utils/stats";

type Theme = "dark" | "light";
type LibraryFilter = "all" | "reading" | "not-started" | "completed";
type LibrarySort = "id" | "progress" | "pages";
type Tab = "overview" | "library" | "stats" | "history";

const GOAL = 10500;
const STORAGE_KEY = "reading-challenge-2027-v1";
const BOOKS_KEY = "reading-challenge-2027-books-v1";
const THEME_KEY = "reading-challenge-2027-theme";

function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { sessions: [] as Session[], dailyMinimum: 20 };
    const parsed = JSON.parse(raw);
    return {
      sessions: Array.isArray(parsed.sessions) ? (parsed.sessions as Session[]) : [],
      dailyMinimum: Number(parsed.dailyMinimum) > 0 ? Number(parsed.dailyMinimum) : 20,
    };
  } catch {
    return { sessions: [] as Session[], dailyMinimum: 20 };
  }
}

function loadBooks(): Book[] {
  try {
    const raw = localStorage.getItem(BOOKS_KEY);
    if (!raw) return initialBooks;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as Book[]) : initialBooks;
  } catch {
    return initialBooks;
  }
}

function loadTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function App() {
  const saved = useMemo(loadSaved, []);
  const today = getLocalDateString();

  const [books, setBooks] = useState<Book[]>(loadBooks);
  const [sessions, setSessions] = useState<Session[]>(saved.sessions);
  const [dailyMinimum, setDailyMinimum] = useState(saved.dailyMinimum);
  const [theme, setTheme] = useState<Theme>(loadTheme);
  const [syncStatus, setSyncStatus] = useState(
    isSupabaseConfigured ? "იტვირთება..." : "ლოკალური რეჟიმი"
  );

  const [selectedDate, setSelectedDate] = useState(today);
  const [bookId, setBookId] = useState(() => String(loadBooks()[0]?.id ?? 1));
  const [pages, setPages] = useState("");
  const [minutes, setMinutes] = useState("");
  const [note, setNote] = useState("");
  const [bookNotes, setBookNotes] = useState<Record<number, string>>(() => {
  try {
    return JSON.parse(localStorage.getItem("reading-challenge-2027-notes") || "{}");
  } catch {
    return {};
  }
});

useEffect(() => {
  try {
    localStorage.setItem("reading-challenge-2027-notes", JSON.stringify(bookNotes));
  } catch {
    // ignore storage errors
  }
}, [bookNotes]);

  const [newBookTitle, setNewBookTitle] = useState("");
  const [newBookPages, setNewBookPages] = useState("");
  const [editingBookId, setEditingBookId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPages, setEditPages] = useState("");

  const [search, setSearch] = useState("");
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>("all");
  const [librarySort, setLibrarySort] = useState<LibrarySort>("id");

  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [message, setMessage] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ sessions, dailyMinimum }));
    } catch {
      setMessage("მონაცემების ბრაუზერში შენახვა ვერ მოხერხდა (შეამოწმე localStorage).");
    }
  }, [sessions, dailyMinimum]);

  useEffect(() => {
    try {
      localStorage.setItem(BOOKS_KEY, JSON.stringify(books));
    } catch {
      // ignore storage errors
    }
  }, [books]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore storage errors for theme preference
    }
  }, [theme]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    async function syncFromCloud() {
      if (!supabase) return;
      try {
        const [booksRes, sessionsRes, settingsRes] = await Promise.all([
          supabase.from("books").select("id, title, total_pages").order("id", { ascending: true }),
          supabase
            .from("reading_sessions")
            .select("id, date, pages, book_id, minutes, note")
            .order("created_at", { ascending: false }),
          supabase.from("user_settings").select("daily_minimum").eq("id", 1).maybeSingle(),
        ]);

        if (!active) return;

        if (booksRes.error || sessionsRes.error || settingsRes.error) {
          setSyncStatus("კავშირის შეცდომა");
          return;
        }

        if (booksRes.data && booksRes.data.length > 0) {
          setBooks(
            booksRes.data.map((b) => ({
              id: Number(b.id),
              title: b.title,
              totalPages: Number(b.total_pages),
            }))
          );
        } else {
          // პირველი ჩართვისას ბაზაში აიტვირთება 46 წიგნი
          await supabase.from("books").insert(
            books.map((b) => ({
              id: b.id,
              title: b.title,
              total_pages: b.totalPages,
            }))
          );
        }

        if (sessionsRes.data) {
          setSessions(
            sessionsRes.data.map((s) => ({
              id: s.id,
              date: s.date,
              pages: Number(s.pages),
              bookId: s.book_id === null ? null : Number(s.book_id),
              minutes: Number(s.minutes ?? 0),
              note: s.note ?? "",
            }))
          );
        }

        if (settingsRes.data?.daily_minimum) {
          setDailyMinimum(Number(settingsRes.data.daily_minimum));
        }

        setSyncStatus("☁ სინქრონიზებულია");
      } catch {
        if (active) setSyncStatus("კავშირის შეცდომა");
      }
    }

    syncFromCloud();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const progressByBook = useMemo(() => {
    const map = new Map<number, number>();
    for (const session of sessions) {
      if (session.bookId !== null) {
        map.set(session.bookId, (map.get(session.bookId) ?? 0) + session.pages);
      }
    }
    return map;
  }, [sessions]);

  const totalRead = useMemo(
    () => sessions.reduce((sum, session) => sum + session.pages, 0),
    [sessions]
  );
  const paceStats = useMemo(() => {
    const yearStart = new Date(2027, 0, 1).getTime();
    const yearEnd = new Date(2027, 11, 31).getTime();
    const now = new Date(today).getTime();
    const daysTotal = 365;
    const elapsed =
      now < yearStart
        ? 0
        : now > yearEnd
        ? daysTotal
        : Math.floor((now - yearStart) / 86400000) + 1;
    const daysLeft = Math.max(1, daysTotal - elapsed);
    const expectedByToday = Math.round((GOAL / daysTotal) * elapsed);
    const diff = totalRead - expectedByToday;
    const neededPerDay = Math.ceil(Math.max(0, GOAL - totalRead) / daysLeft);
    return { expectedByToday, diff, neededPerDay, daysLeft };
  }, [today, totalRead]);
  const totalMinutes = useMemo(
    () => sessions.reduce((sum, session) => sum + session.minutes, 0),
    [sessions]
  );
  const goalPercent = Math.min(100, (totalRead / GOAL) * 100);
  const remaining = Math.max(0, GOAL - totalRead);

  const todayRead = useMemo(
    () => sessions.filter((s) => s.date === today).reduce((sum, s) => sum + s.pages, 0),
    [sessions, today]
  );
  const dailyPercent = Math.min(100, (todayRead / Math.max(1, dailyMinimum)) * 100);
  const dailyRemaining = Math.max(0, dailyMinimum - todayRead);

  const completedBooks = useMemo(
    () => books.filter((book) => (progressByBook.get(book.id) ?? 0) >= book.totalPages).length,
    [books, progressByBook]
  );

  const totalListedPages = useMemo(
    () => books.reduce((sum, book) => sum + book.totalPages, 0),
    [books]
  );

  const { currentStreak, bestStreak } = useMemo(
    () => calculateStreaks(sessions, dailyMinimum, today),
    [sessions, dailyMinimum, today]
  );

  const weeklyData = useMemo(() => getLast7DaysData(sessions, today), [sessions, today]);
  const monthlyData = useMemo(() => getMonthlyData(sessions, 2027), [sessions]);
  const heatmapData = useMemo(
    () => getYearHeatmapData(sessions, dailyMinimum, 2027),
    [sessions, dailyMinimum]
  );

  const achievements = useMemo(
    () => buildAchievements(totalRead, completedBooks, sessions.length, bestStreak),
    [totalRead, completedBooks, sessions.length, bestStreak]
  );
  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = books.filter((book) => {
      if (q && !book.title.toLowerCase().includes(q)) return false;
      const read = progressByBook.get(book.id) ?? 0;
      const isDone = read >= book.totalPages;
      if (libraryFilter === "completed") return isDone;
      if (libraryFilter === "reading") return read > 0 && !isDone;
      if (libraryFilter === "not-started") return read === 0;
      return true;
    });

    return [...list].sort((a, b) => {
      if (librarySort === "pages") return b.totalPages - a.totalPages;
      if (librarySort === "progress") {
        const pctA = Math.min(100, ((progressByBook.get(a.id) ?? 0) / a.totalPages) * 100);
        const pctB = Math.min(100, ((progressByBook.get(b.id) ?? 0) / b.totalPages) * 100);
        return pctB - pctA;
      }
      return a.id - b.id;
    });
  }, [books, search, libraryFilter, librarySort, progressByBook]);

  const previewBooks = useMemo(() => {
    const inProgress = books.filter((book) => {
      const read = progressByBook.get(book.id) ?? 0;
      return read > 0 && read < book.totalPages;
    });
    if (inProgress.length >= 6) return inProgress.slice(0, 6);
    const ids = new Set(inProgress.map((b) => b.id));
    const filler = books.filter((b) => !ids.has(b.id)).slice(0, 6 - inProgress.length);
    return [...inProgress, ...filler];
  }, [books, progressByBook]);

  async function addSession(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedPages = Number(pages);
    const parsedMinutes = Number(minutes || 0);
    if (!Number.isInteger(parsedPages) || parsedPages <= 0 || parsedPages > 5000) {
  setMessage("შეიყვანე გვერდების რეალური რაოდენობა (1-დან 5,000-მდე).");
  return;
    }
    if (!selectedDate) {
      setMessage("აირჩიე კითხვის თარიღი.");
      return;
    }
    const newSession: Session = {
      id: crypto.randomUUID(),
      date: selectedDate,
      pages: parsedPages,
      bookId: bookId === "none" ? null : Number(bookId),
      minutes: Number.isFinite(parsedMinutes) && parsedMinutes > 0 ? parsedMinutes : 0,
      note: note.trim(),
    };
    setSessions((current) => [newSession, ...current]);
    setPages("");
    setMinutes("");
    setNote("");
    setMessage("კითხვის ჩანაწერი წარმატებით დაემატა!");
    window.setTimeout(() => setMessage(""), 3000);

    if (supabase) {
      await supabase.from("reading_sessions").insert({
        id: newSession.id,
        date: newSession.date,
        pages: newSession.pages,
        book_id: newSession.bookId,
        minutes: newSession.minutes,
        note: newSession.note,
      });
    }
  }

  async function addBook(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = newBookTitle.trim();
    const totalPages = Number(newBookPages);
    if (!title || !Number.isInteger(totalPages) || totalPages <= 0) return;
    const nextId = books.reduce((max, b) => Math.max(max, b.id), 0) + 1;
    const newBook: Book = { id: nextId, title, totalPages };
    setBooks((prev) => [...prev, newBook]);
    setNewBookTitle("");
    setNewBookPages("");

    if (supabase) {
      await supabase.from("books").insert({
        id: newBook.id,
        title: newBook.title,
        total_pages: newBook.totalPages,
      });
    }
  }

  function startEditBook(book: Book) {
    setEditingBookId(book.id);
    setEditTitle(book.title);
    setEditPages(String(book.totalPages));
  }

  async function saveEditBook(id: number) {
    const title = editTitle.trim();
    const totalPages = Number(editPages);
    if (!title || !Number.isInteger(totalPages) || totalPages <= 0) return;
    setBooks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, title, totalPages } : b))
    );
    setEditingBookId(null);

    if (supabase) {
      await supabase.from("books").update({ title, total_pages: totalPages }).eq("id", id);
    }
  }

  async function deleteBook(id: number) {
    const book = books.find((b) => b.id === id);
    if (!window.confirm(`ნამდვილად გსურს წიგნის წაშლა: "${book?.title}"?`)) return;
    setBooks((prev) => prev.filter((b) => b.id !== id));
    if (bookId === String(id)) setBookId("none");

    if (supabase) {
      await supabase.from("books").delete().eq("id", id);
    }
  }

  async function deleteSession(id: string) {
    if (!window.confirm("ნამდვილად გსურს ამ ჩანაწერის წაშლა?")) return;
    setSessions((current) => current.filter((session) => session.id !== id));

    if (supabase) {
      await supabase.from("reading_sessions").delete().eq("id", id);
    }
  }

  async function updateDailyMinimum(value: number) {
    const next = Math.max(1, value || 1);
    setDailyMinimum(next);
    if (supabase) {
      await supabase.from("user_settings").upsert({ id: 1, daily_minimum: next });
    }
  }

  function exportCsv() {
    const rows = [["თარიღი", "წიგნი", "გვერდები", "წუთები", "ჩანაწერი"]];
    sessions.forEach((session) => {
      const book = books.find((item) => item.id === session.bookId);
      rows.push([
        session.date,
        book?.title ?? "თავისუფალი კითხვა",
        String(session.pages),
        String(session.minutes),
        session.note,
      ]);
    });
    const csv =
      "\uFEFF" +
      rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "reading-challenge-2027.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const currentBook = (id: number | null) =>
    books.find((book) => book.id === id)?.title ?? "თავისუფალი კითხვა";

  const chartAxisColor = theme === "dark" ? "#888" : "#66666d";
  const chartGridColor = theme === "dark" ? "#2c2c2c" : "#e2e2e7";

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="მთავარი ნავიგაცია">
        <div className="brand">
          <span className="brand-mark">R</span>
          <div>
            <strong>READING</strong>
            <small>CHALLENGE 2027</small>
          </div>
        </div>
        <div className="side-label">სამუშაო სივრცე</div>
        <button
          className={`nav-item ${activeTab === "overview" ? "active" : ""}`}
          aria-current={activeTab === "overview" ? "page" : undefined}
          onClick={() => setActiveTab("overview")}
        >
          <span>▦</span> მთავარი
        </button>
        <button
          className={`nav-item ${activeTab === "library" ? "active" : ""}`}
          aria-current={activeTab === "library" ? "page" : undefined}
          onClick={() => setActiveTab("library")}
        >
          <span>▤</span> ჩემი ბიბლიოთეკა
        </button>
        <button
          className={`nav-item ${activeTab === "stats" ? "active" : ""}`}
          aria-current={activeTab === "stats" ? "page" : undefined}
          onClick={() => setActiveTab("stats")}
        >
          <span>◔</span> სტატისტიკა
        </button>
        <button
          className={`nav-item ${activeTab === "history" ? "active" : ""}`}
          aria-current={activeTab === "history" ? "page" : undefined}
          onClick={() => setActiveTab("history")}
        >
          <span>◷</span> კითხვის ისტორია
        </button>
        <div className="sidebar-bottom">
          <div className="mini-goal">
            <span className="eyebrow">წლიური მიზანი</span>
            <strong>
              10,500 <small>გვერდი</small>
            </strong>
            <div className="progress-track">
              <i style={{ width: `${goalPercent}%` }} />
            </div>
            <small>{goalPercent.toFixed(1)}% შესრულებულია</small>
          </div>
          <div className="profile">
            <div className="avatar">მ</div>
            <div>
              <strong>ჩემი პროფილი</strong>
              <small>{syncStatus}</small>
            </div>
            <span className="online-dot" aria-hidden="true" />
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <span className="eyebrow">შენი პირადი მკითხველის სივრცე</span>
            <h1>
              {activeTab === "overview"
                ? "მთავარი მიმოხილვა"
                : activeTab === "library"
                ? "ჩემი ბიბლიოთეკა"
                : activeTab === "stats"
                ? "სტატისტიკა და მიღწევები"
                : "კითხვის ისტორია"}
            </h1>
          </div>
          <div className="top-actions">
            <button
              className="theme-toggle"
              onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
              aria-label={theme === "dark" ? "ნათელ თემაზე გადართვა" : "ბნელ თემაზე გადართვა"}
              title={theme === "dark" ? "ნათელი თემა" : "ბნელი თემა"}
            >
              {theme === "dark" ? "☀ ნათელი" : "☾ ბნელი"}
            </button>
            <span className="year-pill">● 2027 CHALLENGE</span>
            <div className="date-label">
              {new Date().toLocaleDateString("ka-GE", { day: "numeric", month: "long" })}
            </div>
          </div>
        </header>

        {activeTab === "overview" && (
          <>
            <section className="hero-card">
              <div className="hero-copy">
                <span className="hero-kicker">შენი 2027 წლის გამოწვევა</span>
                <h2>
                  ერთი წელი.
                  <br />
                  <em>10,500 გვერდი.</em>
                </h2>
                <p>
                  ყოველი წაკითხული გვერდი ერთი ნაბიჯია შენი მიზნისკენ. განაგრძე კითხვა — პროგრესი
                  უკვე შენს მხარესაა.
                </p>
                <button
                  className="primary-btn"
                  onClick={() =>
                    document.getElementById("add-reading")?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  + გვერდების დამატება
                </button>
              </div>
              <div className="hero-visual" aria-hidden="true">
                <div className="orbit orbit-one" />
                <div className="orbit orbit-two" />
                <div className="book-stack">
                  <div className="book book-back">
                    READ
                    <br />
                    MORE
                  </div>
                  <div className="book book-front">
                    <span>2027</span>
                    <strong>
                      THE
                      <br />
                      READING
                      <br />
                      YEAR
                    </strong>
                    <small>ONE PAGE AT A TIME</small>
                  </div>
                </div>
                <div className="hero-stamp">
                  YOUR
                  <br />
                  STORY
                  <br />
                  <b>2027</b>
                </div>
              </div>
            </section>

            <section className="stats-grid">
              <article className="stat-card featured">
                <div className="stat-top">
                  <span>წაკითხული გვერდები</span>
                  <span className="stat-icon">↗</span>
                </div>
                <strong>{totalRead.toLocaleString("en-US")}</strong>
                <div className="stat-foot">
                  <span>{goalPercent.toFixed(1)}% წლიური მიზნიდან</span>
                  <span>მიზანი 10,500</span>
                </div>
                <div className="progress-track large">
                  <i style={{ width: `${goalPercent}%` }} />
                </div>
              </article>

              <article className="stat-card">
                <div className="stat-top">
                  <span>დასრულებული წიგნები</span>
                  <span className="stat-icon">▤</span>
                </div>
                <strong>
                  {completedBooks}
                  <small> / {books.length}</small>
                </strong>
                <div className="stat-foot">
                  <span>წიგნების პროგრესი</span>
                  <span>
                    {books.length ? Math.round((completedBooks / books.length) * 100) : 0}%
                  </span>
                </div>
              </article>

              <article className="stat-card">
                <div className="stat-top">
                  <span>დღეს წაკითხული</span>
                  <span className="stat-icon">◷</span>
                </div>
                <strong>
                  {todayRead}
                  <small> / {dailyMinimum} გვ.</small>
                </strong>
                <div className="stat-foot">
                  <span>
                    {dailyRemaining === 0 ? "დღიური მიზანი შესრულდა!" : `დარჩა ${dailyRemaining} გვ.`}
                  </span>
                  <span>{dailyPercent.toFixed(0)}%</span>
                </div>
                <div className="progress-track">
                  <i style={{ width: `${dailyPercent}%` }} />
                </div>
              </article>

              <article className="stat-card">
                <div className="stat-top">
                  <span>მიმდინარე სტრიქი</span>
                  <span className="stat-icon">🔥</span>
                </div>
                <strong>
                  {currentStreak}
                  <small> დღე</small>
                </strong>
                <div className="stat-foot">
                  <span>საუკეთესო: {bestStreak} დღე</span>
                  <span>
                    {Math.floor(totalMinutes / 60)}სთ {totalMinutes % 60}წთ
                  </span>
                </div>
              </article>
            </section>

            <section className="content-grid">
              <div className="panel" id="add-reading">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">დღიური ჩანაწერი</span>
                    <h3>დაამატე წაკითხული გვერდები</h3>
                  </div>
                  <span className="panel-symbol">✎</span>
                </div>
                <form className="reading-form" onSubmit={addSession}>
                  <label>
                    წიგნი
                    <select value={bookId} onChange={(e) => setBookId(e.target.value)}>
                      <option value="none">თავისუფალი კითხვა / სხვა წიგნი</option>
                      {books.map((book) => (
                        <option key={book.id} value={book.id}>
                          {book.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="form-row">
                    <label>
                      თარიღი
                      <input
                        type="date"
                        value={selectedDate}
                        onChange={(e) => setSelectedDate(e.target.value)}
                      />
                    </label>
                    <label>
                      წაკითხული გვერდები
                      <input
                        type="number"
                        min="1"
                        max="5000"
                        step="1"
                        placeholder="მაგ. 25"
                        value={pages}
                        onChange={(e) => setPages(e.target.value)}
                        required
                      />
                    </label>
                  </div>
                  <div className="form-row">
                    <label>
                      კითხვის დრო (წუთი)
                      <input
                        type="number"
                        min="0"
                        placeholder="მაგ. 30"
                        value={minutes}
                        onChange={(e) => setMinutes(e.target.value)}
                      />
                    </label>
                    <label>
                      მოკლე ჩანაწერი
                      <input
                        type="text"
                        placeholder="რას ფიქრობ წაკითხულზე?"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      />
                    </label>
                  </div>
                  <button className="primary-btn full-btn" type="submit">
                    ჩანაწერის შენახვა <span>→</span>
                  </button>
                  {message && (
                    <div className="form-message" role="status" aria-live="polite">
                      {message}
                    </div>
                  )}
                </form>
              </div>

              <div className="panel goal-panel">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">შენი ტემპი</span>
                    <h3>მიზნის კონტროლი</h3>
                  </div>
                  <span className="panel-symbol">◎</span>
                </div>
                <div className="goal-number">
                  {goalPercent.toFixed(1)}
                  <small>%</small>
                </div>
                <div className="progress-track large">
                  <i style={{ width: `${goalPercent}%` }} />
                </div>
                <div className="goal-detail">
                  <span>წაკითხული</span>
                  <strong>{totalRead.toLocaleString("en-US")} გვ.</strong>
                </div>
                <div className="goal-detail">
                  <span>დარჩენილი</span>
                  <strong>{remaining.toLocaleString("en-US")} გვ.</strong>
                </div>
                <div className="goal-detail">
                  <span>სრული სია</span>
                  <strong>{totalListedPages.toLocaleString("en-US")} გვ.</strong>
                </div>
                <div className="goal-detail">
                    <span>საჭირო ტემპი</span>
                      <strong>{paceStats.neededPerDay} გვ./დღე</strong>
                </div>
                <div className="goal-detail">
                    <span>გეგმასთან სხვაობა</span>
                      <strong style={{ color: paceStats.diff >= 0 ? "#22c55e" : "#e04444" }}>
                         {paceStats.diff >= 0 ? `+${paceStats.diff}` : paceStats.diff} გვ.
                      </strong>
                </div>
                <div className="minimum-setting">
                  <label htmlFor="minimum">დღიური მინიმუმი</label>
                  <div>
                    <input
                      id="minimum"
                      type="number"
                      min="1"
                      max="500"
                      value={dailyMinimum}
                      onChange={(e) => updateDailyMinimum(Number(e.target.value))}
                    />
                    <span>გვერდი</span>
                  </div>
                </div>
              </div>
            </section>

            <section className="panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">შენი კოლექცია</span>
                  <h3>კითხვის გეგმა</h3>
                </div>
                <button className="text-btn" onClick={() => setActiveTab("library")}>
                  ყველა წიგნი ({books.length}) →
                </button>
              </div>
              <div className="book-preview">
                {previewBooks.map((book) => {
                  const read = progressByBook.get(book.id) ?? 0;
                  const pct = Math.min(100, (read / book.totalPages) * 100);
                  return (
                    <div className="book-row" key={book.id}>
                      <div className="book-cover">{book.title.slice(0, 1)}</div>
                      <div className="book-info">
                        <strong>{book.title}</strong>
                        <div className="book-progress">
                          <div className="progress-track">
                            <i style={{ width: `${pct}%` }} />
                          </div>
                          <small>
                            {read} / {book.totalPages} გვ.
                          </small>
                        </div>
                      </div>
                      <span className="book-percent">{pct.toFixed(0)}%</span>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {activeTab === "library" && (
          <section className="panel">
            <div className="panel-heading library-header">
              <div>
                <span className="eyebrow">
                  {books.length} წიგნი · {totalListedPages.toLocaleString("en-US")} გვერდი
                </span>
                <h3>შენი 2027 წლის საკითხავი სია</h3>
              </div>
              <div className="library-controls">
                <input
                  className="search-input"
                  placeholder="წიგნის ძიება..."
                  aria-label="წიგნის ძიება"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  className="sort-select"
                  aria-label="დახარისხება"
                  value={librarySort}
                  onChange={(e) => setLibrarySort(e.target.value as LibrarySort)}
                >
                  <option value="id">რიგითი №</option>
                  <option value="progress">პროგრესით</option>
                  <option value="pages">გვერდებით</option>
                </select>
              </div>
            </div>

            <form className="add-book-form" onSubmit={addBook}>
              <label>
                ახალი წიგნის სათაური
                <input
                  type="text"
                  placeholder="მაგ. ატომური ჩვევები"
                  value={newBookTitle}
                  onChange={(e) => setNewBookTitle(e.target.value)}
                  required
                />
              </label>
              <label>
                გვერდების რაოდენობა
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="მაგ. 320"
                  value={newBookPages}
                  onChange={(e) => setNewBookPages(e.target.value)}
                  required
                />
              </label>
              <button className="primary-btn" type="submit">
                + წიგნის დამატება
              </button>
            </form>

            <div className="filter-chips" role="tablist" aria-label="წიგნების ფილტრი">
              {(
                [
                  ["all", "ყველა"],
                  ["reading", "მიმდინარე"],
                  ["not-started", "დასაწყები"],
                  ["completed", "დასრულებული"],
                ] as [LibraryFilter, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  role="tab"
                  aria-selected={libraryFilter === value}
                  className={`chip ${libraryFilter === value ? "active" : ""}`}
                  onClick={() => setLibraryFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>

            {filteredBooks.length === 0 ? (
              <div className="empty-state">
                <div>▤</div>
                <h3>წიგნი ვერ მოიძებნა</h3>
                <p>სცადე სხვა საძიებო სიტყვა ან შეცვალე ფილტრი.</p>
              </div>
            ) : (
              <div className="library-list">
                {filteredBooks.map((book) => {
                  const read = progressByBook.get(book.id) ?? 0;
                  const pct = Math.min(100, (read / book.totalPages) * 100);
                  const left = Math.max(0, book.totalPages - read);
                  const isEditing = editingBookId === book.id;

                  return (
                    <div className="library-item" key={book.id}>
                      <div className="library-cover">{String(book.id).padStart(2, "0")}</div>
                      <div className="library-details">
                        {isEditing ? (
                          <div className="edit-book-row">
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                            />
                            <input
                              type="number"
                              min="1"
                              value={editPages}
                              onChange={(e) => setEditPages(e.target.value)}
                            />
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => saveEditBook(book.id)}
                            >
                              შენახვა
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => setEditingBookId(null)}
                            >
                              გაუქმება
                            </button>
                          </div>
                        ) : (
                          <>
                            <strong>{book.title}</strong>
                            <span>
                              {book.totalPages} გვერდი · წაკითხულია {read} · დარჩა {left}
                            </span>
                            <div className="progress-track">
                              <i style={{ width: `${pct}%` }} />
                            </div>
                            <textarea
                              placeholder="ჩანაწერები / ციტატები ამ წიგნიდან..."
                              value={bookNotes[book.id] ?? ""}
                              onChange={(e) =>
                                setBookNotes((prev) => ({ ...prev, [book.id]: e.target.value }))
                              }
                              rows={2}
                              style={{
                                width: "100%",
                                marginTop: 8,
                                padding: "6px 8px",
                                borderRadius: 6,
                                border: "1px solid var(--border, #333)",
                                background: "transparent",
                                color: "inherit",
                                fontSize: 12,
                                resize: "vertical",
                              }}
                            />
                          </>
                        )}
                      </div>
                      {!isEditing && (
                        <div className="library-actions">
                          <div className={`library-status ${pct >= 100 ? "done" : ""}`}>
                            {pct >= 100 ? "დასრულებულია" : `${pct.toFixed(0)}%`}
                          </div>
                          <button
                            type="button"
                            className="icon-btn"
                            title="რედაქტირება"
                            onClick={() => startEditBook(book)}
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            className="icon-btn danger"
                            title="წიგნის წაშლა"
                            onClick={() => deleteBook(book.id)}
                          >
                            ×
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeTab === "stats" && (
          <>
            <section className="stats-grid">
              <article className="stat-card featured">
                <div className="stat-top">
                  <span>მიმდინარე სტრიქი</span>
                  <span className="stat-icon">🔥</span>
                </div>
                <strong>
                  {currentStreak}
                  <small> დღე</small>
                </strong>
                <div className="stat-foot">
                  <span>დღიური მინიმუმი</span>
                  <span>{dailyMinimum} გვ.</span>
                </div>
              </article>

              <article className="stat-card">
                <div className="stat-top">
                  <span>საუკეთესო სტრიქი</span>
                  <span className="stat-icon">⚡</span>
                </div>
                <strong>
                  {bestStreak}
                  <small> დღე</small>
                </strong>
                <div className="stat-foot">
                  <span>პირადი რეკორდი</span>
                  <span>ყველა დრო</span>
                </div>
              </article>

              <article className="stat-card">
                <div className="stat-top">
                  <span>მიღწევები</span>
                  <span className="stat-icon">🏆</span>
                </div>
                <strong>
                  {unlockedCount}
                  <small> / {achievements.length}</small>
                </strong>
                <div className="stat-foot">
                  <span>გახსნილი ბეჯი</span>
                  <span>{Math.round((unlockedCount / achievements.length) * 100)}%</span>
                </div>
              </article>

              <article className="stat-card">
                <div className="stat-top">
                  <span>კითხვის დრო</span>
                  <span className="stat-icon">⌛</span>
                </div>
                <strong>
                  {Math.floor(totalMinutes / 60)}
                  <small> სთ {totalMinutes % 60} წთ</small>
                </strong>
                <div className="stat-foot">
                  <span>სესიების ჯამი</span>
                  <span>{sessions.length} სესია</span>
                </div>
              </article>
            </section>

            <section className="panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">2027 წლის აქტივობა</span>
                  <h3>კითხვის კალენდრის ჰითმაპი</h3>
                </div>
              </div>
              <div className="heatmap-scroll">
                <div className="heatmap-grid">
                  {heatmapData.map((day) => (
                    <div
                      key={day.date}
                      className={`heatmap-cell level-${day.level}`}
                      title={`${day.date}: ${day.pages} გვერდი`}
                      aria-label={`${day.date}: ${day.pages} გვერდი`}
                    />
                  ))}
                </div>
              </div>
              <div className="heatmap-legend">
                <span>ნაკლები</span>
                <span className="heatmap-cell level-0" />
                <span className="heatmap-cell level-1" />
                <span className="heatmap-cell level-2" />
                <span className="heatmap-cell level-3" />
                <span className="heatmap-cell level-4" />
                <span>მეტი</span>
              </div>
            </section>

            <section className="charts-grid">
              <div className="panel chart-panel">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">ბოლო 7 დღე</span>
                    <h3>კვირის გვერდები</h3>
                  </div>
                </div>
                <div className="chart-wrap">
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={weeklyData}>
                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                      <XAxis dataKey="label" tick={{ fill: chartAxisColor, fontSize: 10 }} />
                      <YAxis tick={{ fill: chartAxisColor, fontSize: 10 }} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          background: theme === "dark" ? "#191919" : "#fff",
                          border: `1px solid ${chartGridColor}`,
                          borderRadius: 8,
                          fontSize: 11,
                        }}
                      />
                      <Bar dataKey="pages" name="გვერდები" fill="#e04444" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="panel chart-panel">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">2027 წლის პროგრესი</span>
                    <h3>თვეების სტატისტიკა</h3>
                  </div>
                </div>
                <div className="chart-wrap">
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={monthlyData}>
                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                      <XAxis dataKey="month" tick={{ fill: chartAxisColor, fontSize: 10 }} />
                      <YAxis tick={{ fill: chartAxisColor, fontSize: 10 }} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          background: theme === "dark" ? "#191919" : "#fff",
                          border: `1px solid ${chartGridColor}`,
                          borderRadius: 8,
                          fontSize: 11,
                        }}
                      />
                      <Bar dataKey="pages" name="გვერდები" fill="#e04444" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            <section className="panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">
                    {unlockedCount} / {achievements.length} გახსნილი
                  </span>
                  <h3>შენი მიღწევები</h3>
                </div>
              </div>
              <div className="achievements-grid">
                {achievements.map((item) => (
                  <div
                    key={item.id}
                    className={`achievement-card ${item.unlocked ? "unlocked" : "locked"}`}
                  >
                    <div className="achievement-icon">{item.icon}</div>
                    <div className="achievement-info">
                      <strong>{item.title}</strong>
                      <p>{item.description}</p>
                      <small>{item.unlocked ? "შესრულებულია ✓" : item.progress}</small>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {activeTab === "history" && (
          <section className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">ყველა ჩანაწერი ({sessions.length})</span>
                <h3>კითხვის ისტორია</h3>
              </div>
              <button className="secondary-btn" onClick={exportCsv}>
                ↓ CSV ექსპორტი
              </button>
            </div>
            {sessions.length === 0 ? (
              <div className="empty-state">
                <div>▤</div>
                <h3>ჯერ ჩანაწერები არ გაქვს</h3>
                <p>დაამატე პირველი წაკითხული გვერდები მთავარ გვერდზე.</p>
                <button className="primary-btn" onClick={() => setActiveTab("overview")}>
                  ჩანაწერის დამატება
                </button>
              </div>
            ) : (
              <div className="history-list">
                {sessions.map((session) => (
                  <div className="history-item" key={session.id}>
                    <div className="history-date">{session.date}</div>
                    <div className="history-book">
                      <strong>{currentBook(session.bookId)}</strong>
                      {session.note && <small>{session.note}</small>}
                    </div>
                    <div className="history-pages">+{session.pages} გვ.</div>
                    <div className="history-time">
                      {session.minutes ? `${session.minutes} წთ` : "—"}
                    </div>
                    <button
                      className="delete-btn"
                      title="ჩანაწერის წაშლა"
                      aria-label={`ჩანაწერის წაშლა: ${currentBook(session.bookId)}, ${session.date}`}
                      onClick={() => deleteSession(session.id)}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <footer className="footer">
          <span>READING CHALLENGE 2027</span>
          <span>ერთი გვერდი ერთ ჯერზე. ♥</span>
          <span>{syncStatus}</span>
        </footer>
      </main>
    </div>
  );
}

export default App;

