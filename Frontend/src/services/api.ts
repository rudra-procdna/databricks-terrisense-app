import { Assumptions, CalculationResponse } from '@/types';

// The backend is typically running on port 8000
const API_URL = process.env.NEXT_PUBLIC_API_URL ;
// const API_URL = `http://localhost:8000` ;

export async function calculateAffordableCoverage(
  file: File,
  assumptions: Assumptions
): Promise<CalculationResponse> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('assumptions', JSON.stringify(assumptions));

  try {
    const response = await fetch(`${API_URL}/calculate`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status} ${response.statusText}`);
    }

    const data: CalculationResponse = await response.json();
    return data;
  } catch (error: any) {
    return {
      success: false,
      error: error.message || 'Unknown error occurred during calculation',
    };
  }
}

export async function extractProducts(file: File): Promise<{ success: boolean; products?: string[]; error?: string }> {
  const formData = new FormData();
  formData.append('file', file);

  try {
    const response = await fetch(`${API_URL}/extract_products`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status} ${response.statusText}`);
    }

    return await response.json();
  } catch (error: any) {
    return {
      success: false,
      error: error.message || 'Unknown error occurred while extracting products',
    };
  }
}

export async function downloadSizingAnalysisExcel(
  file: File,
  assumptions: Assumptions
): Promise<Blob> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('assumptions', JSON.stringify(assumptions));

  const response = await fetch(`${API_URL}/calculate-excel`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw new Error(`API error: ${response.status} ${response.statusText}`);
  }

  return await response.blob();
}
