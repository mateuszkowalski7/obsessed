export type AssetClass =
  | "equity"
  | "index"
  | "etf"
  | "crypto"
  | "commodity"
  | "bond"
  | "fx";

export type TradeDirection = "LONG" | "SHORT";
export type DecisionAction = "TRADE" | "NO_TRADE";

export type RiskLevel = "Low" | "Medium" | "High";
export type MarketRegime =
  | "strong_bull"
  | "moderate_bull"
  | "consolidation"
  | "sideways"
  | "elevated_volatility"
  | "range"
  | "high_volatility"
  | "bear"
  | "panic";

export interface MarketRegimeReport {
  regime: MarketRegime;
  volatilityLevel: number;
  liquidityLevel: number;
  riskAppetite: number;
  trendStrength: number;
  marketBreadth: number;
  sectorHealth: number;
  economicCyclePhase:
    | "expansion"
    | "late_cycle"
    | "slowdown"
    | "contraction"
    | "recovery";
}

export type AgentName =
  | "technical"
  | "fundamental"
  | "macro"
  | "news"
  | "sentiment"
  | "flows"
  | "risk"
  | "data_quality"
  | "devils_advocate";

export interface AgentAssessment {
  agent: AgentName;
  score: number;
  confidence: number;
  verdict: "BULLISH" | "BEARISH" | "NEUTRAL";
  pros: string[];
  cons: string[];
  rationale: string;
}

export interface DataQualityAssessment {
  score: number;
  missingFields: string[];
  conflicts: string[];
  staleDataMinutes: number;
  sourceReliability: number;
}

export interface HistoricalAnalogyStats {
  cases: number;
  upPct: number;
  downPct: number;
  avgReturnPct: number;
  avgDaysToOutcome: number;
  maxDrawdownPct: number;
  distributionBuckets: Array<{ bucket: string; pct: number }>;
}

export interface RiskSizing {
  maxRiskPct: number;
  positionSizeUsd: number;
  positionSizeUnits: number;
  sectorExposurePct: number;
  currencyExposurePct: number;
  concentrationPenalty: number;
}

export interface ConsensusReport {
  agreementPct: number;
  bullishVotes: number;
  bearishVotes: number;
  neutralVotes: number;
  divergenceFlags: string[];
}

export interface RatingComponent {
  name: string;
  weight: number;
  score: number;
  contribution: number;
}

export interface TransparencyMeta {
  fetchedAt: string;
  dataSources: string[];
  topPositiveDrivers: string[];
  topNegativeDrivers: string[];
  uncertainty: string[];
  limitations: string[];
  howToImproveRating: string[];
  invalidationEvents: string[];
}

export interface AnalysisQualityMeta {
  score: number;
  completeness: number;
  freshness: number;
  signalAgreement: number;
  signalConflicts: number;
  sourceQuality: number;
  uncertaintyPenalty: number;
  missingInformationPenalty: number;
}

export interface EdgeScoreBreakdown {
  score: number;
  expectedValue: number;
  riskReward: number;
  historicalWinRate: number;
  signalAgreement: number;
  dataQuality: number;
  regimeFit: number;
  riskPenalty: number;
}

export interface PortfolioRiskReport {
  totalRiskScore: number;
  concentrationRisk: number;
  correlationRisk: number;
  sectorExposure: Array<{ sector: string; exposurePct: number }>;
  geographicExposure: Array<{ region: string; exposurePct: number }>;
  currencyExposure: Array<{ currency: string; exposurePct: number }>;
  valueAtRiskPct: number;
  expectedShortfallPct: number;
  maxPotentialDrawdownPct: number;
  warnings: string[];
}

export interface WatchlistDelta {
  symbol: string;
  name: string;
  ratingNow: number;
  ratingPrev: number;
  edgeNow: number;
  edgePrev: number;
  riskNow: number;
  riskPrev: number;
  sentimentNow: number;
  sentimentPrev: number;
  promotionReason: string;
}

export interface WatchlistSummary {
  scanned: number;
  qualified: number;
  items: WatchlistDelta[];
}

export interface ConfidenceCalibrationReport {
  calibratedConfidencePct: number;
  rawConfidencePct: number;
  reliabilityByBucket: Array<{
    bucket: string;
    predictedPct: number;
    actualPct: number;
    samples: number;
  }>;
}

export interface JournalInsight {
  id: string;
  question: string;
  answer: string;
}

export interface AnalysisFactor {
  key: string;
  name: string;
  weight: number;
  score: number;
  details: string;
}

export interface InvestmentRecommendation {
  id: string;
  symbol: string;
  assetClass: AssetClass;
  name: string;
  action: DecisionAction;
  score: number;
  stars: 1 | 2 | 3 | 4 | 5;
  direction: TradeDirection;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  expectedReturnPct: number;
  riskLevel: RiskLevel;
  horizon: string;
  successProbabilityPct: number;
  modelConfidencePct: number;
  expectedValue: number;
  regime: MarketRegime;
  marketRegimeReport: MarketRegimeReport;
  dataQualityScore: number;
  analysisQuality: AnalysisQualityMeta;
  edgeScore: EdgeScoreBreakdown;
  confidenceCalibration: ConfidenceCalibrationReport;
  portfolioRisk: PortfolioRiskReport;
  consensus: ConsensusReport;
  riskSizing: RiskSizing;
  ratingComponents: RatingComponent[];
  analogy: HistoricalAnalogyStats;
  agentAssessments: AgentAssessment[];
  transparency: TransparencyMeta;
  factors: AnalysisFactor[];
  pros: string[];
  cons: string[];
  invalidationSignals: string[];
  bestEntryWindow: string;
  bestTakeProfitWindow: string;
  alternativeScenarios: string[];
  narrative: string;
  createdAt: string;
}

export interface PaperTrade {
  id: string;
  symbol: string;
  direction: TradeDirection;
  quantity: number;
  price: number;
  side: "BUY" | "SELL";
  value?: number;
  stopLoss?: number;
  takeProfit?: number;
  decisionReason?: string;
  decisionContext?: Record<string, unknown>;
  timestamp: string;
}

export interface AutoTradeDecision {
  id: string;
  symbol: string;
  action: "BUY" | "SELL" | "HOLD";
  direction: TradeDirection;
  score?: number;
  quantity: number;
  seenPrice: number;
  executionPrice?: number | null;
  value: number;
  stopLoss: number;
  takeProfit: number;
  reason: string;
  noBuyReason?: string;
  strategyVersion: string;
  dryRun: boolean;
  dataSource: string;
  executionStatus: "planned" | "executed" | "blocked" | "skipped" | "error";
  executedTradeId?: string | null;
  createdAt: string;
}

export interface TradeReview {
  tradeId: string;
  score: number;
  summary: string;
  whatWentWell: string[];
  mistakes: string[];
  entryQuality: string;
  exitQuality: string;
  lessons: string[];
  improvementActions: string[];
  forecastAlignment?: {
    directionCorrect: boolean;
    entryQuality: "good" | "average" | "poor";
    stopLossQuality: "good" | "average" | "poor";
    takeProfitQuality: "good" | "average" | "poor";
    riskAssessmentQuality: "good" | "average" | "poor";
  };
}

export interface ModelAuditArtifact {
  model: string;
  datasetSnapshot: Record<string, unknown>;
  promptHash: string;
  factorsVersion: string;
  generatedAt: string;
}

export type SubscriptionTier = "free" | "basic" | "pro" | "institutional";

export interface UsageLimits {
  tier: SubscriptionTier;
  dailyAnalyses: number;
  maxOpenPositions: number;
  deepDivePerDay: number;
}

export interface PortfolioPosition {
  symbol: string;
  direction: TradeDirection;
  quantity: number;
  avgPrice: number;
  marketPrice: number;
  unrealizedPnL: number;
  unrealizedPnLPct: number;
}

export interface PortfolioSnapshot {
  initialCapital: number;
  cash: number;
  equity: number;
  pnl: number;
  roiPct: number;
  cagrPct: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  winRatePct: number;
  profitFactor: number;
  avgWin: number;
  avgLoss: number;
  largestWin: number;
  largestLoss: number;
  openPositionsCount: number;
  closedPositionsCount: number;
  positions: PortfolioPosition[];
  trades: PaperTrade[];
  equityCurve: Array<{ date: string; value: number }>;
  journal: Array<{ id: string; date: string; note: string }>;
}

export interface DailyAnalysisOutput {
  asOf: string;
  opportunities: InvestmentRecommendation[];
  rejected: Array<{ symbol: string; reason: string }>;
  noTradeMessage?: string;
  watchlistSummary?: WatchlistSummary;
}

export interface BacktestResult {
  strategy: string;
  period: { from: string; to: string };
  trades: number;
  winRatePct: number;
  cagrPct: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  benchmarkReturnPct: number;
  netReturnPct: number;
  costs: {
    commissionsPct: number;
    spreadPct: number;
    slippagePct: number;
  };
  warnings: string[];
  walkForwardWindows: Array<{
    window: string;
    netReturnPct: number;
    sharpeRatio: number;
    maxDrawdownPct: number;
  }>;
}

export interface InvestmentJournalReport {
  period: string;
  insights: JournalInsight[];
  repeatedMistakes: Array<{ mistake: string; count: number }>;
  bestAssets: Array<{ assetClass: string; winRatePct: number; avgReturnPct: number }>;
  worstAssets: Array<{ assetClass: string; winRatePct: number; avgReturnPct: number }>;
}