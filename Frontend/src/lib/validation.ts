import { z } from 'zod';
import * as XLSX from 'xlsx';
import { REQUIRED_COLUMNS } from '@/config/constants';

export const ProductDataSchema = z.object({
  name: z.string().min(1, 'Product name is required'),
  revenue_year1: z.number().min(0, 'Required'),
  revenue_year2: z.number().min(0, 'Required'),
  revenue_year3: z.number().min(0, 'Required'),
  impactable: z.number().min(0, 'Required'),
  carryover: z.number().min(0, 'Required'),
});

export const AssumptionsSchema = z.object({
  working_days: z.number().min(1, 'Required'),
  calls_per_day: z.number().min(1, 'Required'),
  calls_per_year: z.number().min(1, 'Required'),
  annual_increase_in_sf_cost: z.number().min(0, 'Required'),
  cost_per_rep_first_year: z.number().min(0, 'Required'),
  roi: z.number().min(0, 'Required'),
  gtn: z.number().min(0, 'Required'),
  sales_rep_cost: z.number().min(0, 'Required'),
  products: z.array(ProductDataSchema).min(1, 'At least one product is required'),
});

export async function validateExcelHeaders(file: File): Promise<{ isValid: boolean; error?: string }> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'binary', sheetRows: 1 }); // Read only the first row
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        
        // Convert to array of arrays to get the header row
        const rows: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
        if (rows.length === 0) {
          return resolve({ isValid: false, error: 'File is empty' });
        }

        const headers = rows[0].map((h: string) => h?.toString().trim());
        const missing = REQUIRED_COLUMNS.filter(col => !headers.includes(col));

        if (missing.length > 0) {
          resolve({ isValid: false, error: `Missing required columns: ${missing.join(', ')}` });
        } else {
          resolve({ isValid: true });
        }
      } catch (err) {
        resolve({ isValid: false, error: 'Failed to parse Excel file. Is it corrupted?' });
      }
    };
    reader.onerror = () => resolve({ isValid: false, error: 'Failed to read file' });
    reader.readAsBinaryString(file);
  });
}
