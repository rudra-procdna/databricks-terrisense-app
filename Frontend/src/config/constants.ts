// Only structural columns are required. Market TRx columns are validated
// dynamically based on which products the user selects.
export const REQUIRED_COLUMNS = [
  'NPI Number',
  'Spec Code',
  'Spec Desc',
];

export const DEFAULT_ASSUMPTIONS = {
  working_days: 220,
  calls_per_day: 8,
  calls_per_year: 1760,
  annual_increase_in_sf_cost: 6,
  cost_per_rep_first_year: 275000,
  roi: 100,
  gtn: 1.0,
  sales_rep_cost: 275000,
  products: [
    {
      name: 'Product Name',
      revenue_year1: '' as unknown as number,
      revenue_year2: '' as unknown as number,
      revenue_year3: '' as unknown as number,
      impactable: 65,
      carryover: 40,
    },
  ],
};
