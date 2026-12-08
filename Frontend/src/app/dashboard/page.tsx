"use client";

import React, { useState } from 'react';
import {
  UploadCloud,
  Map,
  FileSpreadsheet,
  Plus,
  Trash2,
  CheckCircle,
  AlertCircle,
  Loader2,
  Download,
  ArrowLeft,
  LogOut
} from 'lucide-react';
import axios from 'axios';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx'; // Add this import at the top
import LogoutModal from '@/components/LogoutModal';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

type WeightRow = {
  id: number;
  column: string;
  weight: number;
};


export default function Dashboard() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [numClusters, setNumClusters] = useState<number>(50);
  const [weights, setWeights] = useState<WeightRow[]>([{ id: 1, column: "", weight: 100 }]);

  const [loadingMap, setLoadingMap] = useState(false);
  const [loadingExcel, setLoadingExcel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const handleNavigation = (path: string) => {
    setNavigatingTo(path);
    router.push(path);
  };

  const handleLogout = () => {
    setShowLogoutModal(true);
  };

  // const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
  //   if (e.target.files && e.target.files[0]) {
  //     setFile(e.target.files[0]);
  //     setError(null);
  //   }
  // };

  // 1. Define the columns to ignore (keep them lowercase for easy matching)
  const EXCLUDED_COLUMNS = [
    'zip code',
    'zip',
    'npi id',
    'npi',
    'customer id',
    'customer name',
    'city',
    'state'
  ];
  const [fileColumns, setFileColumns] = useState<string[]>([]);
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    setFile(selectedFile);
    const reader = new FileReader();

    reader.onload = (event) => {
      try {
        const data = event.target?.result;
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

        if (jsonData.length > 0) {
          const headers = jsonData[0] as string[];

          // 2. Filter out empty columns AND excluded columns
          const validMetrics = headers.filter(header => {
            if (!header || String(header).trim() === '') return false;

            // Check if the lowercase header is in our exclusion list
            const cleanHeader = String(header).toLowerCase().trim();
            return !EXCLUDED_COLUMNS.includes(cleanHeader);
          });

          // 3. Save the clean list to your state
          setFileColumns(validMetrics);
        }
      } catch (error) {
        console.error("Error reading file columns:", error);
      }
    };

    reader.readAsArrayBuffer(selectedFile);
  };

  const addWeightRow = () => {
    const newId = weights.length > 0 ? Math.max(...weights.map(w => w.id)) + 1 : 1;
    setWeights([...weights, { id: newId, column: "", weight: 0 }]);
  };

  const removeWeightRow = (id: number) => {
    setWeights(weights.filter(w => w.id !== id));
  };

  const updateWeight = (id: number, field: 'column' | 'weight', value: string | number) => {
    setWeights(weights.map(w =>
      w.id === id ? { ...w, [field]: value } : w
    ));
  };

  const handleSubmit = async (endpoint: 'map' | 'excel') => {
    if (!file) {
      setError("Please upload a file first.");
      return;
    }

    const totalWeight = weights.reduce((sum, w) => sum + Number(w.weight), 0);
    const validConfig = weights.filter(w => w.column.trim() !== "");

    if (validConfig.length === 0) {
      setError("Please define at least one column for weighting.");
      return;
    }

    const configObject: Record<string, number> = {};
    validConfig.forEach(w => {
      configObject[w.column] = Number(w.weight);
    });

    const formData = new FormData();
    formData.append("file", file);
    formData.append("num_clusters", numClusters.toString());
    formData.append("column_config", JSON.stringify(configObject));
    const envApiUrl = process.env.NEXT_PUBLIC_API_URL;
    const api = (envApiUrl && envApiUrl !== 'undefined') ? envApiUrl : 'http://127.0.0.1:8000';
    const url = endpoint === 'map'
      ? `${api}/optimize_map`
      : `${api}/optimize_excel`; const setLoading = endpoint === 'map' ? setLoadingMap : setLoadingExcel;


    try {
      setLoading(true);
      setError(null);
      setSuccessMsg(null);

      const response = await axios.post(url, formData, {
        responseType: 'blob',
      });

      // Check if the server returned a JSON error response wrapped in a blob
      if (response.data && response.data.type === 'application/json') {
        const text = await response.data.text();
        let errMsg = "Failed to process request. Check if the column names exist in your file.";
        try {
          const json = JSON.parse(text);
          errMsg = json.detail || json.error || errMsg;
        } catch { }
        throw new Error(errMsg);
      }

      const downloadUrl = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.setAttribute('download', endpoint === 'map' ? 'territory_maps.zip' : 'territory_analysis.xlsx');
      document.body.appendChild(link);
      link.click();
      link.remove();

      setSuccessMsg(`Successfully generated ${endpoint === 'map' ? 'Maps' : 'Excel Report'}`);
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to process request. Check if the column names exist in your file.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans animate-in fade-in duration-500">
      <header className="bg-white border-b border-slate-200 px-6 py-1.5 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto flex items-center justify-between">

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
          </div>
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

      <main className="max-w-7xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

          <div className="lg:col-span-7 space-y-6">

            <section className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <span className="flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-xs text-slate-600">1</span>
                Upload Data
              </h2>

              <div className="relative group">
                <input
                  type="file"
                  accept=".csv, .xlsx"
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                />
                <div className={cn(
                  "border-2 border-dashed rounded-lg p-8 text-center transition-all",
                  file ? "border-green-500 bg-green-50/50" : "border-slate-300 hover:border-blue-400 hover:bg-slate-50"
                )}>
                  <div className="flex flex-col items-center justify-center gap-2">
                    {file ? (
                      <>
                        <CheckCircle className="w-10 h-10 text-green-500" />
                        <p className="font-medium text-green-700">{file.name}</p>
                        <p className="text-xs text-green-600">{(file.size / 1024).toFixed(0)} KB</p>
                      </>
                    ) : (
                      <>
                        <UploadCloud className="w-10 h-10 text-slate-400 group-hover:text-blue-500 transition-colors" />
                        <p className="font-medium text-slate-600">Click or Drag Excel/CSV file here</p>
                        <p className="text-xs text-slate-400">Must contain Zip Code column</p>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </section>

            <section className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <h2 className="text-lg font-semibold mb-6 flex items-center gap-2">
                <span className="flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-xs text-slate-600">2</span>
                Configuration
              </h2>

              <div className="mb-8">
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Target Number of Territories (K)
                </label>
                <div className="flex items-center gap-4">
                  <input
                    type="range"
                    min="2"
                    max="200"
                    value={numClusters}
                    onChange={(e) => setNumClusters(Number(e.target.value))}
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                  <input
                    type="number"
                    value={numClusters}
                    onChange={(e) => setNumClusters(Number(e.target.value))}
                    className="w-20 p-2 border border-slate-300 rounded-md text-center font-bold text-blue-600"
                  />
                </div>
                <p className="text-xs text-slate-500 mt-2">
                  Additional scenarios will be created for  <b>{Math.max(2, numClusters - 5)}</b> and <b>{numClusters + 5}</b> territories.
                </p>
              </div>

              <div className="h-px bg-slate-100 my-6" />

              <div>
                <div className="flex items-center justify-between mb-4">
                  <label className="block text-sm font-medium text-slate-700">
                    Optimization Logic (Weighted Columns)
                  </label>
                  <button
                    onClick={addWeightRow}
                    className="text-xs flex items-center gap-1 text-blue-600 font-medium hover:text-blue-800"
                  >
                    <Plus className="w-3 h-3" /> Add Column
                  </button>
                </div>

                <div className="space-y-3">
                  {weights.map((row) => (
                    <div key={row.id} className="flex gap-3 items-center animate-in fade-in slide-in-from-left-4 duration-300">
                      {/* <div className="flex-1">
                        <input
                          type="text"
                          placeholder="Exact Column Name (e.g. Sales)"
                          value={row.column}
                          onChange={(e) => updateWeight(row.id, 'column', e.target.value)}
                          className="w-full p-2 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div> */}
                      <div className="flex-1">
                        {fileColumns.length > 0 ? (
                          // Show Dropdown if file is uploaded and columns are extracted
                          <select
                            value={row.column}
                            onChange={(e) => updateWeight(row.id, 'column', e.target.value)}
                            className="w-full p-2 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none cursor-pointer"
                          >
                            <option value="" disabled>Select a metric...</option>
                            {fileColumns.map((col, idx) => (
                              <option key={idx} value={col}>
                                {col}
                              </option>
                            ))}
                          </select>
                        ) : (
                          // Fallback: Show disabled input if no file is uploaded yet
                          <input
                            type="text"
                            disabled
                            placeholder="Upload file to select column..."
                            className="w-full p-2 text-sm border border-slate-200 bg-slate-50 text-slate-400 rounded-md cursor-not-allowed outline-none"
                          />
                        )}
                      </div>
                      <div className="w-24 relative">
                        <input
                          type="number"
                          placeholder="%"
                          value={row.weight}
                          onChange={(e) => updateWeight(row.id, 'weight', e.target.value)}
                          className="w-full p-2 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 outline-none pr-6"
                        />
                        <span className="absolute right-2 top-2 text-slate-400 text-sm">%</span>
                      </div>
                      <button
                        onClick={() => removeWeightRow(row.id)}
                        className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-md transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-slate-400 mt-3">
                  * Ensure column names match your Excel file header exactly.
                </p>
              </div>
            </section>
          </div>

          <div className="lg:col-span-5 space-y-6">

            <div className="bg-slate-900 text-white rounded-xl shadow-lg p-6">
              <h3 className="text-lg font-medium mb-4">Ready to Optimize</h3>

              <div className="space-y-4">
                <div className="flex justify-between items-center text-sm text-slate-300 border-b border-slate-700 pb-2">
                  <span>File Status</span>
                  <span className={file ? "text-green-400 font-medium" : "text-slate-500"}>
                    {file ? "Ready" : "Waiting"}
                  </span>
                </div>
                <div className="flex justify-between items-center text-sm text-slate-300 border-b border-slate-700 pb-2">
                  <span>Logic</span>
                  <span className="text-white">
                    {weights.length} Criteria Defined
                  </span>
                </div>
                <div className="flex justify-between items-center text-sm text-slate-300 pb-2">
                  <span>Territories</span>
                  <span className="text-white font-mono bg-slate-800 px-2 py-1 rounded">
                    K = {numClusters} (±5)
                  </span>
                </div>
              </div>

              {error && (
                <div className="mt-6 p-3 bg-red-500/10 border border-red-500/20 rounded-lg flex items-start gap-2">
                  <AlertCircle className="w-5 h-5 text-red-500 shrink-0" />
                  <p className="text-xs text-red-200">{error}</p>
                </div>
              )}

              {successMsg && (
                <div className="mt-6 p-3 bg-green-500/10 border border-green-500/20 rounded-lg flex items-start gap-2">
                  <CheckCircle className="w-5 h-5 text-green-500 shrink-0" />
                  <p className="text-xs text-green-200">{successMsg}</p>
                </div>
              )}
            </div>

            {/* <div className="grid gap-4">
              <button
                onClick={() => handleSubmit('map')}
                disabled={loadingMap || loadingExcel || !file}
                className="group relative w-full flex items-center justify-center gap-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white py-4 rounded-xl font-semibold shadow-md transition-all active:scale-[0.98]"
              >
                {loadingMap ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Map className="w-5 h-5 group-hover:scale-110 transition-transform" />
                )}
                Generate Visual Maps (ZIP)
              </button>

              <button
                onClick={() => handleSubmit('excel')}
                disabled={loadingMap || loadingExcel || !file}
                className="group w-full flex items-center justify-center gap-3 bg-white hover:bg-slate-50 border-2 border-slate-200 text-slate-700 py-4 rounded-xl font-semibold transition-all active:scale-[0.98]"
              >
                {loadingExcel ? (
                  <Loader2 className="w-5 h-5 animate-spin text-slate-600" />
                ) : (
                  <FileSpreadsheet className="w-5 h-5 text-green-600 group-hover:scale-110 transition-transform" />
                )}
                Download Excel Analysis
              </button>
            </div> */}


            <section className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <h2 className="text-lg font-semibold mb-6 flex items-center gap-2">
                <span className="flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-xs text-slate-600">3</span>
                Execute Analysis
              </h2>

              <div className="grid gap-4">
                <button
                  onClick={() => handleSubmit('map')}
                  disabled={loadingMap || loadingExcel || !file}
                  className="group relative w-full flex items-center justify-center gap-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white py-4 rounded-xl font-semibold shadow-md transition-all active:scale-[0.98]"
                >
                  {loadingMap ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Map className="w-5 h-5 group-hover:scale-110 transition-transform" />
                  )}
                  Generate Visual Maps (ZIP)
                </button>

                <button
                  onClick={() => handleSubmit('excel')}
                  disabled={loadingMap || loadingExcel || !file}
                  className="group w-full flex items-center justify-center gap-3 bg-white hover:bg-slate-50 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed border-2 border-slate-200 text-slate-700 py-4 rounded-xl font-semibold transition-all active:scale-[0.98]"
                >
                  {loadingExcel ? (
                    <Loader2 className="w-5 h-5 animate-spin text-slate-600" />
                  ) : (
                    <FileSpreadsheet className="w-5 h-5 text-green-600 group-hover:scale-110 transition-transform" />
                  )}
                  Download Excel Analysis
                </button>
              </div>
            </section>
            <div className="bg-blue-50 border border-blue-100 p-4 rounded-lg text-xs text-blue-800 leading-relaxed">
              <strong>Tip:</strong> The 3-Scenario analysis creates "Original", "Original - 5", and "Original + 5" clusters. Download the Visual Map to see the geographic spread, then use the Excel sheet for detailed zip-level assignments.
            </div>

          </div>
        </div>
      </main>

      <LogoutModal
        isOpen={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        onConfirm={() => handleNavigation('/login')}
        isLoading={navigatingTo === '/login'}
      />
    </div>
  );
}