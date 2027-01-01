export const typeDefs = `
  type Cryptocurrency {
    id: Int!
    symbol: String!
    name: String!
    coinGeckoId: String!
    imageUrl: String
    currentPrice: Float
    marketCap: Float
    volume24h: Float
    priceChange24h: Float
    priceChangePercentage24h: Float
    high24h: Float
    low24h: Float
    athPrice: Float
    athDate: String
    atlPrice: Float
    atlDate: String
    circulatingSupply: Float
    totalSupply: Float
    maxSupply: Float
  }

  type PricePoint {
    timestamp: String!
    price: Float!
    volume24h: Float
    marketCap: Float
  }

  type MarketStats {
    high24h: Float
    low24h: Float
    athPrice: Float
    athDate: String
    atlPrice: Float
    atlDate: String
    circulatingSupply: Float
    totalSupply: Float
    maxSupply: Float
  }

  type PriceHistory {
    cryptoId: Int!
    symbol: String!
    name: String!
    data: [PricePoint!]!
  }

  type RealizedVolatility {
    windowDays: Int!
    annualizedVolatility: Float
  }

  type ReturnDistribution {
    skewness: Float!
    excessKurtosis: Float!
  }

  type HarCoefficients {
    intercept: Float!
    daily: Float!
    weekly: Float!
    monthly: Float!
  }

  type ForecastHorizon {
    days: Int!
    annualizedVolatility: Float!
  }

  type HarForecast {
    model: String!
    coefficients: HarCoefficients!
    rSquared: Float!
    observations: Int!
    horizons: [ForecastHorizon!]!
  }

  type VarBacktest {
    days: Int!
    exceptions: Int!
    expectedExceptions: Float!
    kupiecPValue: Float!
    christoffersenPValue: Float!
    conditionalCoveragePValue: Float!
    passes: Boolean!
  }

  type VarMethodResult {
    method: String!
    valueAtRisk: Float!
    expectedShortfall: Float!
    backtest: VarBacktest!
  }

  type VarLevel {
    confidence: Float!
    methods: [VarMethodResult!]!
  }

  type ValueAtRisk {
    windowDays: Int!
    studentTDegreesOfFreedom: Float!
    levels: [VarLevel!]!
  }

  type TestResult {
    statistic: Float!
    pValue: Float!
  }

  type DatedVolatility {
    date: String!
    annualizedVolatility: Float!
  }

  type QqPoint {
    theoretical: Float!
    sample: Float!
  }

  type GarchSummary {
    omega: Float!
    alpha: Float!
    beta: Float!
    persistence: Float!
    logLikelihood: Float!
    aic: Float!
    bic: Float!
    observations: Int!
    halfLifeDays: Float!
    currentVolatility: Float!
    longRunVolatility: Float!
    conditionalVolatility: [DatedVolatility!]!
    forecast: [ForecastHorizon!]!
    ljungBoxResiduals: TestResult!
    ljungBoxSquaredResiduals: TestResult!
    standardizedExcessKurtosis: Float!
    normalQq: [QqPoint!]!
  }

  type Drawdowns {
    maxDrawdown: Float!
    peakDate: String!
    troughDate: String!
    recoveryDate: String
    currentDrawdown: Float!
    longestDrawdownDays: Int!
  }

  type DatedReturn {
    date: String!
    return: Float!
  }

  type WorstWeek {
    startDate: String!
    endDate: String!
    return: Float!
  }

  type Beta {
    windowDays: Int!
    observations: Int!
    beta: Float!
    correlation: Float!
  }

  type PerformanceSummary {
    annualizedReturn: Float!
    sharpeRatio: Float
    sortinoRatio: Float
    calmarRatio: Float
    drawdown: Drawdowns!
    worstDays: [DatedReturn!]!
    worstWeek: WorstWeek!
    betaToBitcoin: [Beta!]
  }

  type Regime {
    trend: String!
    movingAverage: Float!
    priceToMovingAverage: Float!
    volatilityPercentile: Float!
    volatilityLevel: String!
  }

  type MarketRiskRow {
    coinId: String!
    asOf: String!
    volatility30d: Float
    currentDrawdown: Float
    valueAtRisk95: Float
    regime: Regime
    lastDayReturn: Float
    lastDayValueAtRisk95: Float
  }

  type MarketEvent {
    coinId: String!
    kind: String!
  }

  type MarketRisk {
    computedAt: String!
    rows: [MarketRiskRow!]!
    previousComputedAt: String
    events: [MarketEvent!]!
  }

  type RegimeState {
    name: String!
    dailyMean: Float!
    annualizedVolatility: Float!
    stayProbability: Float!
    expectedDays: Float!
    longRunShare: Float!
  }

  type RegimeModelHistory {
    dates: [String!]!
    filtered: [Float!]!
    smoothed: [Float!]!
  }

  type RegimeModel {
    coinId: String!
    asOf: String!
    observations: Int!
    logLikelihood: Float!
    aic: Float!
    bic: Float!
    oneStateBic: Float!
    supported: Boolean!
    states: [RegimeState!]!
    turbulentProbability: Float!
    nextDayTurbulentProbability: Float!
    history: RegimeModelHistory!
  }

  type ScenarioFanDay {
    day: Int!
    quantiles: [Float!]!
  }

  type ScenarioTailRisk {
    confidence: Float!
    valueAtRisk: Float!
    expectedShortfall: Float!
  }

  type ScenarioDrawdown {
    threshold: Float!
    probability: Float!
  }

  type ScenarioBin {
    lower: Float!
    upper: Float!
    probability: Float!
  }

  type ScenarioHorizon {
    days: Int!
    mean: Float!
    standardError: Float!
    tailRisk: [ScenarioTailRisk!]!
    drawdownProbabilities: [ScenarioDrawdown!]!
    distribution: [ScenarioBin!]!
  }

  type ScenarioModel {
    model: String!
    startingVolatility: Float
    fan: [ScenarioFanDay!]!
    horizons: [ScenarioHorizon!]!
  }

  type Scenario {
    coinId: String!
    asOf: String!
    startPrice: Float!
    observations: Int!
    paths: Int!
    quantiles: [Float!]!
    models: [ScenarioModel!]!
  }

  type PortfolioCoin {
    coinId: String!
    symbol: String!
    name: String!
    marketCap: Float!
    annualizedVolatility: Float!
    windowReturn: Float!
  }

  type PortfolioHolding {
    coinId: String!
    weight: Float!
    riskShare: Float!
  }

  type Portfolio {
    strategy: String!
    holdings: [PortfolioHolding!]!
    forecastVolatility: Float!
    windowReturn: Float!
    effectiveHoldings: Float!
  }

  type PortfolioSnapshot {
    asOf: String!
    windowStart: String!
    observations: Int!
    maxWeight: Float!
    shrinkage: Float!
    averageCorrelation: Float!
    coins: [PortfolioCoin!]!
    portfolios: [Portfolio!]!
  }

  type CrossoverVariant {
    short: Int!
    long: Int!
    position: Int!
    since: String
    sharpe: Float!
    totalReturn: Float!
    trades: Int!
    timeInMarket: Float!
  }

  type PerformanceLine {
    sharpe: Float!
    totalReturn: Float!
    maxDrawdown: Float!
  }

  type BestCrossover {
    short: Int!
    long: Int!
    sharpe: Float!
    probabilisticSharpe: Float!
    deflatedSharpe: Float!
  }

  type WalkForwardFold {
    from: String!
    short: Int!
    long: Int!
  }

  type OpenTrade {
    since: String!
    return: Float!
  }

  type EquityPoint {
    date: String!
    strategy: Float!
    holding: Float!
  }

  type WalkForwardResult {
    from: String!
    days: Int!
    strategy: PerformanceLine!
    holding: PerformanceLine!
    timeInMarket: Float!
    trades: Int!
    closedTrades: Int!
    winRate: Float
    openTrade: OpenTrade
    folds: [WalkForwardFold!]!
    equity: [EquityPoint!]!
  }

  type SignalSummary {
    coinId: String!
    asOf: String!
    cost: Float!
    evaluatedFrom: String!
    observations: Int!
    variants: [CrossoverVariant!]!
    impliedTrials: Float!
    best: BestCrossover!
    holding: PerformanceLine!
    walkForward: WalkForwardResult!
    timingPValue: Float!
    shuffles: Int!
  }

  type RiskSummary {
    coinId: String!
    asOf: String
    observations: Int!
    missingDays: Int!
    realizedVolatility: [RealizedVolatility!]!
    ewmaVolatility: Float
    returnDistribution: ReturnDistribution
    volatilityForecast: HarForecast
    valueAtRisk: ValueAtRisk
    garch: GarchSummary
    performance: PerformanceSummary
    regime: Regime
  }

  enum TimeRange {
    DAY
    WEEK
    MONTH
    YEAR
    ALL
  }

  # Notification Enums
  enum NotificationRuleType {
    MA_CROSSOVER
    PRICE_MA_CROSSOVER
    RISK_EVENT
  }

  # The nightly risk changes a RISK_EVENT rule can report
  enum RiskEventKind {
    varBreach
    volatilityHigh
    volatilityEased
  }

  type RiskEvent {
    kind: RiskEventKind!
    date: String!
    dayReturn: Float
    valueAtRisk95: Float
    volatilityPercentile: Float
  }

  enum CrossDirection {
    ABOVE
    BELOW
    BOTH
  }

  enum CrossoverType {
    GOLDEN_CROSS
    DEATH_CROSS
    PRICE_ABOVE_MA
    PRICE_BELOW_MA
  }

  # Notification Rule Type
  type NotificationRule {
    ruleId: String!
    userId: String!
    coinId: String!
    coinSymbol: String!
    ruleType: NotificationRuleType!
    maPeriods: [Int!]!
    crossDirection: CrossDirection!
    riskEvents: [RiskEventKind!]
    inAppEnabled: Boolean!
    emailEnabled: Boolean!
    isActive: Boolean!
    lastTriggeredAt: String
    createdAt: String!
    updatedAt: String!
  }

  # MA Value for notification details
  type MAValue {
    period: Int!
    value: Float!
  }

  # Notification Type
  type Notification {
    notificationId: String!
    userId: String!
    ruleId: String!
    coinId: String!
    coinSymbol: String!
    # Null on risk change notifications, which carry riskEvents instead
    crossoverType: CrossoverType
    maPeriods: [Int!]!
    priceAtCrossover: Float
    maValuesAtCrossover: [MAValue!]!
    riskEvents: [RiskEvent!]
    isRead: Boolean!
    emailSent: Boolean!
    triggeredAt: String!
    createdAt: String!
  }

  # Notification Rule Inputs
  input CreateNotificationRuleInput {
    coinId: String!
    coinSymbol: String!
    ruleType: NotificationRuleType!
    maPeriods: [Int!]
    crossDirection: CrossDirection
    riskEvents: [RiskEventKind!]
    inAppEnabled: Boolean!
    emailEnabled: Boolean!
  }

  input UpdateNotificationRuleInput {
    maPeriods: [Int!]
    riskEvents: [RiskEventKind!]
    crossDirection: CrossDirection
    inAppEnabled: Boolean
    emailEnabled: Boolean
    isActive: Boolean
  }

  # A signed-in user's portfolio: coins from the nightly risk models and how many of each they hold
  type Holding {
    coinId: String!
    quantity: Float!
  }

  type Holdings {
    holdings: [Holding!]!
    updatedAt: String
  }

  # Today's weights applied to each past day's returns: the risk of the portfolio held now
  type HoldingRisk {
    coinId: String!
    quantity: Float!
    price: Float!
    value: Float!
    weight: Float!
    # Days without a close, where the last one was carried forward
    filledDays: Int!
    annualizedVolatility: Float
    riskShare: Float
  }

  type HoldingsVolatility {
    windowDays: Int!
    annualizedVolatility: Float!
    diversificationRatio: Float
    averageCorrelation: Float
    shrinkage: Float!
    # In the order of holdings; null for a coin whose price doesn't move
    correlations: [[Float]!]!
    betaToBitcoin: Float
    correlationToBitcoin: Float
    bitcoinAnnualizedVolatility: Float!
  }

  type HoldingsValueAtRisk {
    windowDays: Int!
    confidence: Float!
    valueAtRisk: Float!
    expectedShortfall: Float!
    valueAtRiskUsd: Float!
    expectedShortfallUsd: Float!
    backtest: VarBacktest!
    bitcoinValueAtRisk: Float!
    bitcoinValueAtRiskUsd: Float!
  }

  type HoldingsRisk {
    asOf: String!
    value: Float!
    observations: Int!
    effectiveHoldings: Float!
    holdings: [HoldingRisk!]!
    volatility: HoldingsVolatility
    valueAtRisk: HoldingsValueAtRisk
  }

  input HoldingInput {
    coinId: String!
    quantity: Float!
  }

  type UserPreferences {
    userId: String!
    colorMode: String!
    enabledMAPeriods: [Int!]!
    defaultTimeRange: String!
    showDifference: Boolean!
    dashboardCoins: [String!]
  }

  input UserPreferencesInput {
    userId: String!
    colorMode: String!
    enabledMAPeriods: [Int!]!
    defaultTimeRange: String!
    showDifference: Boolean!
    dashboardCoins: [String!]
  }

  # The risk agent: answers questions about a coin's risk from the site's own data, for signed-in users
  type AgentToolCall {
    name: String!
    # The tool's arguments as JSON
    input: String!
    ok: Boolean!
  }

  type AgentAnswer {
    answer: String!
    # False when the agent stopped without a finished answer
    complete: Boolean!
    toolCalls: [AgentToolCall!]!
    remaining: Int!
  }

  type AgentQuota {
    available: Boolean!
    limit: Int!
    remaining: Int!
  }

  type Query {
    cryptocurrencies: [Cryptocurrency!]!
    cryptocurrency(symbol: String!): Cryptocurrency
    priceHistory(symbol: String!, timeRange: TimeRange!): PriceHistory
    marketStats(symbol: String!): MarketStats
    topCryptocurrencies(limit: Int): [Cryptocurrency!]!
    riskSummary(coinId: String!): RiskSummary!
    marketRisk: MarketRisk
    regimeModel(coinId: String!): RegimeModel
    scenario(coinId: String!): Scenario
    signals(coinId: String!): SignalSummary
    portfolios: PortfolioSnapshot
    userPreferences(userId: String!): UserPreferences

    # Notification Queries
    myHoldings: Holdings!
    # Null without holdings
    myHoldingsRisk: HoldingsRisk
    notificationRules(coinId: String): [NotificationRule!]!
    notificationRule(ruleId: String!): NotificationRule
    notifications(limit: Int, unreadOnly: Boolean): [Notification!]!
    unreadNotificationCount: Int!

    agentQuota: AgentQuota!
  }

  type Mutation {
    refreshCryptoData(symbol: String!): Cryptocurrency
    saveUserPreferences(input: UserPreferencesInput!): UserPreferences!

    # Notification Mutations
    # Replaces the whole list; an empty list deletes the holdings
    saveHoldings(holdings: [HoldingInput!]!): Holdings!
    deleteHoldings: Boolean!
    createNotificationRule(input: CreateNotificationRuleInput!): NotificationRule!
    updateNotificationRule(ruleId: String!, input: UpdateNotificationRuleInput!): NotificationRule!
    deleteNotificationRule(ruleId: String!): Boolean!
    markNotificationAsRead(notificationId: String!): Notification!
    markAllNotificationsAsRead: Boolean!

    askAgent(question: String!): AgentAnswer!
  }
`;
