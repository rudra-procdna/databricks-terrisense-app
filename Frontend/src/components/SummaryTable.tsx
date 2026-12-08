'use client';

import React from 'react';
import { DecileSummaryRow } from '@/types';

interface SummaryTableProps {
  data: DecileSummaryRow[];
}

export default function SummaryTable({ data }: SummaryTableProps) {
  if (!data || data.length === 0) return null;

  const totalCoveredHCPs = data.reduce((sum, row) => sum + row.covered_hcps, 0);
  const totalCalls = data.reduce((sum, row) => sum + row.calls, 0);
  const totalFTE = data.reduce((sum, row) => sum + row.fte, 0);
  const avgRevCovered = data.reduce((sum, row) => sum + row.revenue_covered_pct, 0) / (data.length || 1);
  const avgRevNotCovered = data.reduce((sum, row) => sum + row.revenue_not_covered_pct, 0) / (data.length || 1);

  const formatPercent = (val: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'percent',
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(val);
  };

  const formatWholePercent = (val: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'percent',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(val);
  };

  const formatNumber = (val: number, maxDecimals = 0) => {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: maxDecimals,
    }).format(val);
  };

  return (
    <div className="bg-white shadow-sm border border-slate-200 rounded-xl overflow-hidden mt-8">
      <div className="px-6 py-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">Affordable coverage (Decile level Summary)</h3>
          <p className="text-sm text-slate-500 mt-1">Output generated from the model assumptions.</p>
        </div>
      </div>
      
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50">
            <tr>
              <th scope="col" className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Decile</th>
              <th scope="col" className="px-6 py-3 text-right text-xs font-semibold text-slate-600 uppercase tracking-wider"># of Covered HCPs</th>
              <th scope="col" className="px-6 py-3 text-right text-xs font-semibold text-slate-600 uppercase tracking-wider">Call Frequency</th>
              <th scope="col" className="px-6 py-3 text-right text-xs font-semibold text-slate-600 uppercase tracking-wider"># Calls</th>
              <th scope="col" className="px-6 py-3 text-right text-xs font-semibold text-slate-600 uppercase tracking-wider">FTE</th>
              <th scope="col" className="px-6 py-3 text-right text-xs font-semibold text-slate-600 uppercase tracking-wider">ROI</th>
              <th scope="col" className="px-6 py-3 text-right text-xs font-semibold text-slate-600 uppercase tracking-wider">% of Revenue Covered</th>
              <th scope="col" className="px-6 py-3 text-right text-xs font-semibold text-slate-600 uppercase tracking-wider">% of Revenue Not Covered</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-slate-200">
            {data.map((row) => (
              <tr key={row.decile} className="hover:bg-slate-50 transition-colors">
                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900">{row.decile}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600 text-right">{formatNumber(row.covered_hcps)}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600 text-right">{row.call_frequency || '-'}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600 text-right">{formatNumber(row.calls)}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600 text-right">{formatNumber(row.fte, 1)}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600 text-right">{formatWholePercent(row.roi)}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600 text-right">{formatWholePercent(row.revenue_covered_pct)}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600 text-right">{formatWholePercent(row.revenue_not_covered_pct)}</td>
              </tr>
            ))}
            
            {/* Bold Premium Total Row */}
            <tr className="bg-slate-50/80 font-bold border-t-2 border-slate-300">
              <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-slate-900">Total</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-slate-900 text-right">{formatNumber(totalCoveredHCPs)}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-slate-500 text-right">-</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-slate-900 text-right">{formatNumber(totalCalls)}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-slate-900 text-right">{formatNumber(totalFTE)}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-slate-500 text-right">-</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-slate-900 text-right">{formatWholePercent(avgRevCovered)}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-slate-900 text-right">{formatWholePercent(avgRevNotCovered)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
