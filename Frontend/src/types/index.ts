export interface ProductData {
  name: string;
  revenue_year1: number;
  revenue_year2: number;
  revenue_year3: number;
  impactable: number;
  carryover: number;
}

export interface Assumptions {
  working_days: number;
  calls_per_day: number;
  calls_per_year: number;
  annual_increase_in_sf_cost: number;
  cost_per_rep_first_year: number;
  roi: number;
  gtn: number;
  sales_rep_cost: number;
  products: ProductData[];
}

export interface DecileSummaryRow {
  decile: number;
  covered_hcps: number;
  call_frequency: number;
  calls: number;
  fte: number;
  roi: number;
  revenue_covered_pct: number;
  revenue_not_covered_pct: number;
}

export interface CalculationResponse {
  success: boolean;
  session_id?: string;
  summary?: DecileSummaryRow[];
  kpis?: {
    hcp_per_rep: number;
  };
  error?: string;
}
