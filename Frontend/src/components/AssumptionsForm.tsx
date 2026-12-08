'use client';

import React from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AssumptionsSchema } from '@/lib/validation';
import { DEFAULT_ASSUMPTIONS } from '@/config/constants';
import { Assumptions, ProductData } from '@/types';
import { Trash2, Package } from 'lucide-react';

interface AssumptionsFormProps {
  onSubmit: (data: Assumptions) => void;
  isLoading: boolean;
  isReady: boolean;
  availableProducts?: string[];
  currentValues?: Assumptions | null;
}

export default function AssumptionsForm({ onSubmit, isLoading, isReady, availableProducts, currentValues }: AssumptionsFormProps) {
  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<Assumptions>({
    resolver: zodResolver(AssumptionsSchema),
    defaultValues: DEFAULT_ASSUMPTIONS,
  });

  // Keep form in sync when currentValues changes (e.g. from chat updates)
  React.useEffect(() => {
    if (currentValues) {
      reset(currentValues);
    }
  }, [currentValues, reset]);

  const { fields, append, remove, replace } = useFieldArray({
    control,
    name: 'products',
  });

  const numProducts = fields.length;

  React.useEffect(() => {
    // Only populate default blank products if there are no existing products in currentValues
    const hasExistingProducts = currentValues?.products && currentValues.products.length > 0;
    if (availableProducts && availableProducts.length > 0 && !hasExistingProducts) {
      // Use replace to atomically set the entire array, preventing React StrictMode double-append bugs
      const newProducts = availableProducts.map((pName) => ({
        name: pName,
        revenue_year1: '' as unknown as number,
        revenue_year2: '' as unknown as number,
        revenue_year3: '' as unknown as number,
        impactable: 65,
        carryover: 40,
      } as ProductData));
      
      replace(newProducts);
    }
  }, [availableProducts, replace, currentValues]);

  const handleProductToggle = (productName: string, isChecked: boolean) => {
    if (isChecked) {
      append({
        name: productName,
        revenue_year1: '' as unknown as number,
        revenue_year2: '' as unknown as number,
        revenue_year3: '' as unknown as number,
        impactable: 65,
        carryover: 40,
      } as ProductData);
    } else {
      const idx = fields.findIndex(f => f.name === productName);
      if (idx !== -1) {
        remove(idx);
      }
    }
  };

  // Helper component for simple input fields
  const InputField = ({
    label,
    name,
    step = 'any',
    prefix = '',
    suffix = '',
  }: {
    label: string;
    name: any;
    step?: string;
    prefix?: string;
    suffix?: string;
  }) => {
    const fieldError = name
      .split('.')
      .reduce((obj: any, key: string) => obj?.[key], errors);

    return (
      <div className="flex flex-col space-y-1.5">
        <label className="text-xs font-semibold text-slate-600 mb-1">{label}</label>
        <div className="relative">
          {prefix && (
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <span className="text-slate-500 sm:text-sm">{prefix}</span>
            </div>
          )}
          <input
            type="number"
            step={step}
            className={`block w-full rounded-md bg-slate-50 border-slate-300 shadow-sm focus:bg-white focus:border-blue-500 focus:ring-blue-500 sm:text-sm p-2 border transition-colors ${
              prefix ? 'pl-7' : ''
            } ${suffix ? 'pr-8' : ''} ${
              fieldError ? 'border-red-500 focus:border-red-500 focus:ring-red-500 bg-red-50' : ''
            }`}
            {...register(name, { valueAsNumber: true })}
          />
          {suffix && (
            <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
              <span className="text-slate-500 sm:text-sm">{suffix}</span>
            </div>
          )}
        </div>
        {fieldError && (
          <span className="text-xs text-red-500 mt-1">{fieldError?.message as string}</span>
        )}
      </div>
    );
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-8 bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
      <div className="border-b border-slate-200 pb-4">
        <h3 className="text-lg font-semibold text-slate-900">Model Assumptions</h3>
        <p className="text-sm text-slate-500">Adjust the parameters below to calculate affordable coverage.</p>
      </div>

      {/* ================= SALES DATA SECTION ================= */}
      <div>
        <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4 border-b border-slate-100 pb-2">
          Sales Data
        </h4>
        <div className="grid grid-cols-1 gap-y-6 gap-x-6 sm:grid-cols-2 md:grid-cols-3">
          <InputField label="No. of Working Days" name="working_days" />
          <InputField label="Calls / Day" name="calls_per_day" />
          <InputField label="Annual Increase SF Cost" name="annual_increase_in_sf_cost" step="0.01" suffix="%" />
          <InputField label="Cost / Rep Year 1" name="cost_per_rep_first_year" prefix="$" />
        </div>
      </div>

      {/* ================= MARKET DATA SECTION ================= */}
      <div className="space-y-6">
        <div className="border-b border-slate-100 pb-2">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
            Market Data
          </h4>
        </div>

        {/* Dynamic Product Selection - Styled with State-of-the-Art Modern UI */}
        {availableProducts && availableProducts.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-slate-50/60 p-3.5 rounded-2xl border border-slate-200/40 select-none shadow-sm transition-all duration-300 hover:border-slate-200/80">
            <span className="text-[11px] text-slate-400 font-bold uppercase tracking-wider pl-1 select-none">
              Select Active Products:
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {availableProducts.map(pName => {
                const isSelected = fields.some(f => f.name === pName);
                return (
                  <button
                    key={pName}
                    type="button"
                    onClick={() => handleProductToggle(pName, !isSelected)}
                    className={`group flex items-center gap-2.5 px-4 py-2 rounded-xl text-sm font-semibold border transition-all duration-300 ease-out cursor-pointer select-none active:scale-95 ${
                      isSelected
                        ? 'bg-blue-50/40 border-blue-500 text-blue-600 shadow-sm ring-4 ring-blue-50 font-bold'
                        : 'bg-white border-slate-200 text-slate-600 shadow-sm hover:border-slate-300 hover:text-slate-800 hover:bg-slate-50/50 hover:shadow'
                    }`}
                  >
                    {/* Modern Circular indicator */}
                    <span className={`flex items-center justify-center w-4 h-4 rounded-full transition-all duration-300 border ${
                      isSelected 
                        ? 'bg-blue-600 border-blue-600 text-white' 
                        : 'border-slate-300 bg-white text-transparent group-hover:border-slate-400'
                    }`}>
                      <svg className="w-2.5 h-2.5 stroke-current stroke-[3.5px]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    </span>
                    <span className="tracking-tight">{pName}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ROI field (shared, not per-product) */}
        <div className="grid grid-cols-1 gap-y-6 gap-x-6 sm:grid-cols-2 md:grid-cols-3 mb-6">
          <InputField label="ROI %" name="roi" step="1" suffix="%" />
        </div>

        {/* Per-Product Panels */}
        <div className="space-y-4">
          {fields.map((field, index) => {
            const productErrors = (errors.products as any)?.[index];
            return (
              <div
                key={field.id}
                className="border border-slate-200 rounded-xl p-5 bg-slate-50/50 transition-all animate-in fade-in slide-in-from-top-2 duration-300"
              >
                {/* Product header */}
                <div className="flex items-center gap-2 mb-4">
                  <div className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-100 text-blue-700">
                    <Package className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex-1">
                    <input
                      type="text"
                      placeholder={`Product ${index + 1} name`}
                      className={`text-sm font-semibold text-slate-800 bg-transparent border-0 border-b border-dashed border-slate-300 focus:border-blue-500 focus:outline-none focus:ring-0 pb-0.5 w-full transition-colors ${
                        productErrors?.name ? 'border-red-400' : ''
                      }`}
                      {...register(`products.${index}.name`)}
                    />
                    {productErrors?.name && (
                      <span className="text-xs text-red-500">{productErrors.name?.message}</span>
                    )}
                  </div>
                  {index > 0 && (
                    <button
                      type="button"
                      onClick={() => remove(index)}
                      className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-md transition-colors"
                      title="Remove product"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Product fields grid */}
                <div className="grid grid-cols-1 gap-y-4 gap-x-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
                  <InputField
                    label="Year 1 Revenue"
                    name={`products.${index}.revenue_year1`}
                    prefix="$"
                  />
                  <InputField
                    label="Year 2 Revenue"
                    name={`products.${index}.revenue_year2`}
                    prefix="$"
                  />
                  <InputField
                    label="Year 3 Revenue"
                    name={`products.${index}.revenue_year3`}
                    prefix="$"
                  />
                  <InputField
                    label="Impactable %"
                    name={`products.${index}.impactable`}
                    step="1"
                    suffix="%"
                  />
                  <InputField
                    label="Carryover %"
                    name={`products.${index}.carryover`}
                    step="1"
                    suffix="%"
                  />
                </div>
              </div>
            );
          })}
        </div>


      </div>

      {/* ================= ACTION BUTTON ================= */}
      <div className="pt-4 flex justify-end border-t border-slate-200">
        <button
          type="submit"
          disabled={!isReady || isLoading}
          className={`inline-flex items-center px-6 py-2.5 border border-transparent text-sm font-semibold rounded-lg shadow-sm text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-all ${
            !isReady || isLoading
              ? 'bg-slate-300 cursor-not-allowed'
              : 'bg-blue-600 hover:bg-blue-700 hover:shadow'
          }`}
        >
          {isLoading ? (
            <>
              <svg className="animate-spin -ml-1 mr-3 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Calculating...
            </>
          ) : (
            'Calculate Affordable Coverage'
          )}
        </button>
      </div>
    </form>
  );
}