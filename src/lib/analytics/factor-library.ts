export interface FactorTemplate {
  key: string;
  name: string;
  weight: number;
  description: string;
}

export const FACTOR_LIBRARY: FactorTemplate[] = [
  { key: "macro_regime", name: "Rezim Makro", weight: 0.09, description: "Inflacja, PMI, zatrudnienie, konsumpcja, cykl polityki monetarnej." },
  { key: "rates_and_yields", name: "Stopy i Rentownosci", weight: 0.07, description: "Krzywa rentownosci, real rates, spready kredytowe." },
  { key: "fundamentals", name: "Fundamenty", weight: 0.1, description: "Przychody, marze, FCF, ROIC, bilans, guidance." },
  { key: "valuation", name: "Wycena", weight: 0.08, description: "P/E, EV/EBITDA, DCF, premia za ryzyko vs historia i sektor." },
  { key: "technicals", name: "Analiza Techniczna", weight: 0.1, description: "Trend wielohoryzontowy, momentum, wsparcia/opor, struktura rynku." },
  { key: "volume_and_flow", name: "Wolumen i Order Flow", weight: 0.08, description: "Delta wolumenu, flow opcyjny, dark pool, COT." },
  { key: "cross_asset", name: "Korelacje Miedzyrynkowe", weight: 0.06, description: "Powiazania risk-on/risk-off, beta do indeksow i czynnikow." },
  { key: "news_and_sentiment", name: "Sentyment i Newsflow", weight: 0.08, description: "Agencje, social media, nastroje, pozycjonowanie tlumu." },
  { key: "event_risk", name: "Ryzyko Wydarzen", weight: 0.07, description: "Decyzje bankow centralnych, wybory, wojny, dane makro." },
  { key: "liquidity_volatility", name: "Plynnosc i Zmiennosc", weight: 0.08, description: "ATR, implied vol, depth book, slippage i płynność." },
  { key: "seasonality", name: "Sezonowosc", weight: 0.04, description: "Historyczne anomalia miesieczne i kwartalne." },
  { key: "insider_and_ownership", name: "Insider i Ownership", weight: 0.05, description: "Insider buying/selling, short interest, pozycjonowanie funduszy." },
  { key: "regime_similarity", name: "Podobienstwo Historyczne", weight: 0.05, description: "Analogiczne sytuacje historyczne i outcome distribution." },
  { key: "execution_quality", name: "Jakosc Egzekucji", weight: 0.05, description: "Jakosc sygnalu wejscia, RR, timing i egzekucja." },
];