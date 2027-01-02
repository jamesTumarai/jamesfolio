import Decimal from 'decimal.js';

export const SHARES_PER_CONTRACT = 100;

export interface PutPlan {
  shares: number;
  strike: number;
  premium: number;
  contracts: number;
}

export interface PutOutcome {
  price: number;
  stock: number;
  put: number;
  withPut: number;
  difference: number;
}

export interface PutSummary {
  cost: number;
  coveredShares: number;
  uncoveredShares: number;
  extraShares: number;
  breakEven: number;
}

const D = Decimal;

export function summarizePut(p: PutPlan): PutSummary {
  const insured = p.contracts * SHARES_PER_CONTRACT;
  return {
    cost: new D(p.premium).mul(insured).toNumber(),
    coveredShares: Math.min(p.shares, insured),
    uncoveredShares: D.max(0, new D(p.shares).minus(insured)).toNumber(),
    extraShares: D.max(0, new D(insured).minus(p.shares)).toNumber(),
    breakEven: new D(p.strike).minus(p.premium).toNumber(),
  };
}

export function outcomeAt(p: PutPlan, price: number): PutOutcome {
  const insured = p.contracts * SHARES_PER_CONTRACT;
  const stock = new D(p.shares).mul(price);
  const put = D.max(0, new D(p.strike).minus(price)).mul(insured);
  const difference = put.minus(new D(p.premium).mul(insured));
  return {
    price,
    stock: stock.toNumber(),
    put: put.toNumber(),
    withPut: stock.plus(difference).toNumber(),
    difference: difference.toNumber(),
  };
}
