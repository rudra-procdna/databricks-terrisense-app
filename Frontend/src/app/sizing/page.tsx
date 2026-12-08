// 'use client';

// import React, { useState } from 'react';
// import { useRouter } from 'next/navigation';
// import FileUpload from '@/components/FileUpload';
// import AssumptionsForm from '@/components/AssumptionsForm';
// import SummaryTable from '@/components/SummaryTable';
// import { calculateAffordableCoverage } from '@/services/api';
// import { Assumptions, DecileSummaryRow } from '@/types';
// import { Activity } from 'lucide-react';

// export default function Home() {
//   const router = useRouter();
//   const [file, setFile] = useState<File | null>(null);
//   const [summaryData, setSummaryData] = useState<DecileSummaryRow[] | null>(null);
//   const [kpis, setKpis] = useState<{ hcp_per_rep: number } | null>(null);
//   const [isLoading, setIsLoading] = useState(false);
//   const [error, setError] = useState<string | null>(null);

//   const handleFileSelect = (selectedFile: File | null) => {
//     setFile(selectedFile);
//     if (!selectedFile) {
//       setSummaryData(null);
//       setError(null);
//     }
//   };

//   const handleCalculate = async (assumptions: Assumptions) => {
//     if (!file) return;

//     setIsLoading(true);
//     setError(null);
//     setSummaryData(null);

//     const response = await calculateAffordableCoverage(file, assumptions);

//     if (response.success && response.summary) {
//       setSummaryData(response.summary);
//       if (response.kpis) {
//         setKpis(response.kpis);
//       }
//     } else {
//       setError(response.error || 'An unexpected error occurred.');
//     }

//     setIsLoading(false);
//   };

//   return (
//     <main className="min-h-screen bg-slate-50 text-slate-900 font-sans">
//       <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        
//         {/* Header */}
//         <div className="mb-8 pb-4 border-b border-slate-200">
//           <div className="flex flex-wrap gap-3 items-center justify-between mb-2">
//             <div className="flex items-center space-x-3">
//               <div className="bg-blue-600 p-1.5 rounded-md text-white">
//                 <Activity className="w-5 h-5" />
//               </div>
//               <h1 className="text-2xl font-bold text-slate-900">Healthcare Sizing Model</h1>
//             </div>
//             <div className="flex items-center gap-2">
//               <button
//                 onClick={() => router.push('/selection')}
//                 className="px-3 py-1.5 rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100 transition-colors text-sm font-medium"
//               >
//                 Back to Selection
//               </button>
//               <button
//                 onClick={() => router.push('/login')}
//                 className="px-3 py-1.5 rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors text-sm font-medium"
//               >
//                 Logout
//               </button>
//             </div>
//           </div>
//           <p className="text-slate-600 max-w-3xl">
//             Upload your market data and configure the model assumptions below to generate the affordable coverage decile summary.
//           </p>
//         </div>

//         <div className="space-y-8">
//           {/* File Upload Section */}
//           <section className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
//             <div className="mb-4 border-b border-slate-200 pb-4">
//               <h2 className="text-lg font-semibold text-slate-900">1. Upload Market Data</h2>
//               <p className="text-sm text-slate-500">Provide an Excel file containing NPI and TRx market data.</p>
//             </div>
//             <FileUpload onFileSelect={handleFileSelect} />
//           </section>

//           {/* Assumptions Form */}
//           <section>
//             <AssumptionsForm 
//               onSubmit={handleCalculate} 
//               isLoading={isLoading} 
//               isReady={!!file} 
//             />
//           </section>

//           {/* Error Banner */}
//           {error && (
//             <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-md shadow-sm">
//               <div className="flex">
//                 <div className="flex-shrink-0">
//                   <svg className="h-5 w-5 text-red-400" viewBox="0 0 20 20" fill="currentColor">
//                     <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
//                   </svg>
//                 </div>
//                 <div className="ml-3">
//                   <h3 className="text-sm font-medium text-red-800">Calculation Error</h3>
//                   <div className="mt-2 text-sm text-red-700">
//                     <p>{error}</p>
//                   </div>
//                 </div>
//               </div>
//             </div>
//           )}

//           {/* Summary Output */}
//           {summaryData && (
//             <section className="animate-in fade-in slide-in-from-bottom-4 duration-500">
//               {kpis && (
//                 <div className="mb-6 grid grid-cols-1 md:grid-cols-3 gap-6">
//                   <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
//                     <div>
//                       <p className="text-sm font-medium text-slate-500">HCPs / Rep</p>
//                       <p className="text-2xl font-bold text-slate-900 mt-1">{kpis.hcp_per_rep}</p>
//                     </div>
//                     <div className="bg-emerald-100 p-3 rounded-full">
//                       <Activity className="w-6 h-6 text-emerald-600" />
//                     </div>
//                   </div>
//                 </div>
//               )}
//               <SummaryTable data={summaryData} />
//             </section>
//           )}
//         </div>
//       </div>
//     </main>
//   );
// }



'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import FileUpload from '@/components/FileUpload';
import AssumptionsForm from '@/components/AssumptionsForm';
import SummaryTable from '@/components/SummaryTable';
import { calculateAffordableCoverage, downloadSizingAnalysisExcel } from '@/services/api';
import LogoutModal from '@/components/LogoutModal';
import { Assumptions, DecileSummaryRow } from '@/types';
import { Activity, LogOut, ArrowLeft, Loader2, Download } from 'lucide-react';
import ChatPanel from '@/components/ChatPanel';

export default function Home() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [summaryData, setSummaryData] = useState<DecileSummaryRow[] | null>(null);
  const [kpis, setKpis] = useState<{ hcp_per_rep: number } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractedProducts, setExtractedProducts] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [lastAssumptions, setLastAssumptions] = useState<Assumptions | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);

  // Load session state on mount
  useEffect(() => {
    const cachedSessionId = sessionStorage.getItem('terrisense_sizing_session_id');
    const cachedSummaryData = sessionStorage.getItem('terrisense_sizing_summary_data');
    const cachedKpis = sessionStorage.getItem('terrisense_sizing_kpis');
    const cachedLastAssumptions = sessionStorage.getItem('terrisense_sizing_last_assumptions');
    const cachedExtractedProducts = sessionStorage.getItem('terrisense_sizing_extracted_products');
    const cachedFileName = sessionStorage.getItem('terrisense_sizing_file_name');
    const cachedFileSize = sessionStorage.getItem('terrisense_sizing_file_size');

    if (cachedSessionId) setSessionId(cachedSessionId);
    if (cachedSummaryData) setSummaryData(JSON.parse(cachedSummaryData));
    if (cachedKpis) setKpis(JSON.parse(cachedKpis));
    if (cachedLastAssumptions) setLastAssumptions(JSON.parse(cachedLastAssumptions));
    if (cachedExtractedProducts) setExtractedProducts(JSON.parse(cachedExtractedProducts));
    
    if (cachedFileName) {
      const dummyBlob = new Blob([""], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const dummyFile = new File([dummyBlob], cachedFileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      setFile(dummyFile);
    }
  }, []);

  // Save session state to sessionStorage when it changes
  useEffect(() => {
    if (sessionId) {
      sessionStorage.setItem('terrisense_sizing_session_id', sessionId);
    } else {
      sessionStorage.removeItem('terrisense_sizing_session_id');
    }
  }, [sessionId]);

  useEffect(() => {
    if (summaryData) {
      sessionStorage.setItem('terrisense_sizing_summary_data', JSON.stringify(summaryData));
    } else {
      sessionStorage.removeItem('terrisense_sizing_summary_data');
    }
  }, [summaryData]);

  useEffect(() => {
    if (kpis) {
      sessionStorage.setItem('terrisense_sizing_kpis', JSON.stringify(kpis));
    } else {
      sessionStorage.removeItem('terrisense_sizing_kpis');
    }
  }, [kpis]);

  useEffect(() => {
    if (lastAssumptions) {
      sessionStorage.setItem('terrisense_sizing_last_assumptions', JSON.stringify(lastAssumptions));
    } else {
      sessionStorage.removeItem('terrisense_sizing_last_assumptions');
    }
  }, [lastAssumptions]);

  useEffect(() => {
    if (extractedProducts && extractedProducts.length > 0) {
      sessionStorage.setItem('terrisense_sizing_extracted_products', JSON.stringify(extractedProducts));
    } else {
      sessionStorage.removeItem('terrisense_sizing_extracted_products');
    }
  }, [extractedProducts]);

  useEffect(() => {
    if (file && file.size > 0) {
      sessionStorage.setItem('terrisense_sizing_file_name', file.name);
      sessionStorage.setItem('terrisense_sizing_file_size', String(file.size));
    }
  }, [file]);

  const handleNavigation = (path: string) => {
    setNavigatingTo(path);
    router.push(path);
  };

  const handleLogout = () => {
    setShowLogoutModal(true);
  };

  const handleFileSelect = async (selectedFile: File | null) => {
    setFile(selectedFile);
    if (!selectedFile) {
      setSummaryData(null);
      setError(null);
      setExtractedProducts([]);
      return;
    }

    // Call extraction endpoint
    setIsExtracting(true);
    setError(null);
    import('@/services/api').then(async ({ extractProducts }) => {
      const result = await extractProducts(selectedFile);
      if (result.success && result.products) {
        setExtractedProducts(result.products);
      } else {
        // If it fails or no products found, we default to empty (fallback handles it)
        console.warn('Failed to extract products or no products found:', result.error);
        setExtractedProducts([]);
      }
      setIsExtracting(false);
    });
  };

  const handleCalculate = async (assumptions: Assumptions) => {
    if (!file) return;
    if (file.size === 0) {
      setError("Your session was restored. Please drag & drop or select your original market data file again to run a new calculation.");
      return;
    }

    setIsLoading(true);
    setError(null);
    setSummaryData(null);

    const response = await calculateAffordableCoverage(file, assumptions);

    if (response.success && response.summary) {
      setSummaryData(response.summary);
      setLastAssumptions(assumptions);

      if (response.session_id) {
        setSessionId(response.session_id);
      }

      if (response.kpis) {
        setKpis(response.kpis);
      }
    } else {
      setError(response.error || 'An unexpected error occurred.');
    }

    setIsLoading(false);
  };

  const handleDownloadExcel = async () => {
    if (!file || !lastAssumptions) return;
    if (file.size === 0) {
      setError("Your session was restored. Please drag & drop or select your original market data file again to download the Excel output.");
      return;
    }

    setIsDownloading(true);
    setError(null);

    try {
      const blob = await downloadSizingAnalysisExcel(file, lastAssumptions);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'sizing_analysis.xlsx');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err.message || 'Failed to download Excel file.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 font-sans pb-12 animate-in fade-in duration-500">
      {/* ── Consistent sticky header with logos ────────────────── */}
      <header className="bg-white border-b border-slate-200 px-6 py-1.5 sticky top-0 z-10 shadow-sm">
        <div className="max-w-7xl mx-auto flex items-center justify-between">

          {/* Left: ProcDNA → divider → Terrisense */}
          <div className="flex items-center gap-3">
            <img
              src="/images/Logo.png"
              alt="ProcDNA logo"
              className="h-12 w-auto"
            />
            <div className="w-px h-8 bg-slate-200" />
            <img
              src="/images/T_logo.png"
              alt="Terrisense logo"
              className="h-12 w-auto"
            />
            <div className="w-px h-8 bg-slate-200 ml-2" />
            <span className="text-sm font-semibold text-slate-500 tracking-wide uppercase">Healthcare Sizing</span>
          </div>

          {/* Right: Navigation */}
          <div className="flex items-center gap-4">
            <button
              onClick={() => handleNavigation('/selection')}
              disabled={navigatingTo !== null}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-slate-600 hover:bg-slate-100 transition-colors text-sm font-medium disabled:opacity-50"
            >
              {navigatingTo === '/selection' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowLeft className="w-4 h-4" />
              )}
              Back to Selection
            </button>
            <div className="w-px h-5 bg-slate-200"></div>
            <button
              onClick={handleLogout}
              disabled={navigatingTo !== null}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-slate-600 hover:text-red-600 hover:bg-red-50 transition-colors text-sm font-medium disabled:opacity-50"
            >
              {navigatingTo === '/login' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogOut className="w-4 h-4" />
              )}
              Logout
            </button>
          </div>
        </div>
      </header>


      {/* Main Centered Content */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        
        {/* Step 1: Upload */}
        <section className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">1. Upload Market Data</h2>
            <p className="text-sm text-slate-500 mt-1">Provide your Excel file containing NPI and TRx market data to begin.</p>
          </div>
          <FileUpload onFileSelect={handleFileSelect} file={file} />
        </section>

        {/* Step 2: Assumptions Form */}
        <section className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="mb-6">
            <h2 className="text-base font-semibold text-slate-900">2. Configure Assumptions</h2>
            <p className="text-sm text-slate-500 mt-1">Adjust the sales and market parameters below to calculate affordable coverage.</p>
          </div>
          
          {isExtracting ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin mb-4 text-blue-500" />
              <p>Extracting products from file...</p>
            </div>
          ) : (
            <AssumptionsForm 
              onSubmit={handleCalculate} 
              isLoading={isLoading} 
              isReady={!!file}
              availableProducts={extractedProducts}
              currentValues={lastAssumptions}
            />
          )}
        </section>

        {/* Error State */}
        {error && (
          <div className="bg-red-50 border border-red-200 p-4 rounded-xl shadow-sm flex items-start gap-3">
            <svg className="h-5 w-5 text-red-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div>
              <h3 className="text-sm font-semibold text-red-800">Calculation Error</h3>
              <p className="text-sm text-red-600 mt-1">{error}</p>
            </div>
          </div>
        )}

        {/* Step 3: Results */}
        {summaryData && (
          <section className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {kpis && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-500 mb-1">Target Reps</p>
                    <p className="text-3xl font-bold text-slate-900">
                      {summaryData && summaryData.length > 0 
                        ? (() => {
                            const totalHCPs = summaryData.reduce((sum, row) => sum + row.covered_hcps, 0);
                            const totalFTE = summaryData.reduce((sum, row) => sum + row.fte, 0);
                            return totalFTE > 0 ? Math.floor(totalHCPs / totalFTE) : 0;
                          })()
                        : (kpis ? kpis.hcp_per_rep : 0)}
                    </p>
                  </div>
                  <div className="bg-blue-50 p-3 rounded-full">
                    <Activity className="w-6 h-6 text-blue-600" />
                  </div>
                </div>
              </div>
            )}
            
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">Affordable Coverage Summary</h3>
                {/* <button
                  onClick={handleDownloadExcel}
                  disabled={isDownloading}
                  className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors text-sm font-semibold shadow-sm disabled:opacity-50"
                >
                  {isDownloading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  {isDownloading ? 'Downloading...' : 'Download Sizing Excel'}
                </button> */}
              </div>
              <div className="p-0">
                <SummaryTable data={summaryData} />
              </div>
            </div>
          </section>
        )}
      </div>

      <LogoutModal
        isOpen={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        onConfirm={() => {
          sessionStorage.clear();
          handleNavigation('/login');
        }}
        isLoading={navigatingTo === '/login'}
      />

      {sessionId && (
        <ChatPanel
          sessionId={sessionId}
          currentAssumptions={lastAssumptions}
          onResult={(data) => {

            console.log("ON RESULT CALLED");
            console.log(data);

            if (data.summary) {
              console.log("UPDATING SUMMARY");
              setSummaryData(data.summary);
            }

            if (data.kpis) {
              console.log("UPDATING KPIS");
              setKpis(data.kpis);
            }

            if (data.updated_assumptions) {
              console.log("UPDATING ASSUMPTIONS", data.updated_assumptions);
              setLastAssumptions(data.updated_assumptions);
            }
          }}
        />
      )}
    </main>
  );
}