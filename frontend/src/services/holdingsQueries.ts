import { gql } from '@apollo/client';

export const GET_MY_HOLDINGS = gql`
  query GetMyHoldings {
    myHoldings {
      holdings {
        coinId
        quantity
      }
      updatedAt
    }
  }
`;

export const GET_MY_HOLDINGS_RISK = gql`
  query GetMyHoldingsRisk {
    myHoldingsRisk {
      asOf
      value
      observations
      effectiveHoldings
      holdings {
        coinId
        quantity
        price
        value
        weight
        filledDays
        annualizedVolatility
        riskShare
      }
      volatility {
        windowDays
        annualizedVolatility
        diversificationRatio
        averageCorrelation
        shrinkage
        correlations
        betaToBitcoin
        correlationToBitcoin
        bitcoinAnnualizedVolatility
      }
      valueAtRisk {
        windowDays
        confidence
        valueAtRisk
        expectedShortfall
        valueAtRiskUsd
        expectedShortfallUsd
        backtest {
          days
          exceptions
          expectedExceptions
          kupiecPValue
          christoffersenPValue
          conditionalCoveragePValue
          passes
        }
        bitcoinValueAtRisk
        bitcoinValueAtRiskUsd
      }
    }
  }
`;

export const SAVE_HOLDINGS = gql`
  mutation SaveHoldings($holdings: [HoldingInput!]!) {
    saveHoldings(holdings: $holdings) {
      holdings {
        coinId
        quantity
      }
      updatedAt
    }
  }
`;

export const DELETE_HOLDINGS = gql`
  mutation DeleteHoldings {
    deleteHoldings
  }
`;
