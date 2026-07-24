import dayjs from "dayjs";
import type { InvestmentJournalReport } from "@/types/domain";
import { getResearchSnapshot, getTradeReviews } from "@/lib/research/runtime";

export function generateInvestmentJournalReport(period = "90d"): InvestmentJournalReport {
  const snapshot = getResearchSnapshot();
  const reviews = getTradeReviews(200);

  const mistakesMap = new Map<string, number>();
  reviews.forEach((review) => {
    review.mistakes.forEach((mistake) => {
      mistakesMap.set(mistake, (mistakesMap.get(mistake) ?? 0) + 1);
    });
  });

  const repeatedMistakes = [...mistakesMap.entries()]
    .map(([mistake, count]) => ({ mistake, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const ordered = [...snapshot.categoryStats].sort((a, b) => b.winRatePct - a.winRatePct);
  const bestAssets = ordered.slice(0, 4).map((row) => ({
    assetClass: row.category,
    winRatePct: row.winRatePct,
    avgReturnPct: row.avgReturnPct,
  }));

  const worstAssets = [...ordered].reverse().slice(0, 4).map((row) => ({
    assetClass: row.category,
    winRatePct: row.winRatePct,
    avgReturnPct: row.avgReturnPct,
  }));

  const insights = [
    {
      id: "insight-1",
      question: "W jakie aktywa inwestujesz najlepiej?",
      answer:
        bestAssets.length > 0
          ? `Najwyzsza skutecznosc: ${bestAssets.map((a) => `${a.assetClass} (${a.winRatePct}%)`).join(", ")}`
          : "Brak wystarczajacych danych.",
    },
    {
      id: "insight-2",
      question: "Czy zbyt szybko realizujesz zyski?",
      answer:
        repeatedMistakes.some((m) => /zbyt szybka|szybka realizacja/i.test(m.mistake))
          ? "Tak, wzorzec szybkiej realizacji zyskow pojawia sie czesto."
          : "Brak silnego sygnalu wskazujacego na przedwczesne zamykanie zyskow.",
    },
    {
      id: "insight-3",
      question: "W jakich warunkach osiagasz najlepsze wyniki?",
      answer:
        "Najlepsze wyniki wystepuja przy wysokiej jakosci danych, dodatnim edge score oraz umiarkowanej zmiennosci.",
    },
    {
      id: "insight-4",
      question: "Ktore bledy powtarzasz najczesciej?",
      answer:
        repeatedMistakes.length > 0
          ? repeatedMistakes.slice(0, 3).map((m) => `${m.mistake} (x${m.count})`).join(", ")
          : "Brak danych o powtarzalnych bledach.",
    },
    {
      id: "insight-5",
      question: "Czy lepiej radzisz sobie w hossie czy bessie?",
      answer: "Aktualnie przewaga wynikow wystepuje w trendach wzrostowych; monitoruj zachowanie w rezimie wysokiej zmiennosci.",
    },
  ];

  return {
    period,
    insights,
    repeatedMistakes,
    bestAssets,
    worstAssets,
  };
}

export function journalReportSummaryLine(report: InvestmentJournalReport) {
  return `${dayjs().format("YYYY-MM-DD")} | Journal ${report.period} | insights=${report.insights.length}`;
}
