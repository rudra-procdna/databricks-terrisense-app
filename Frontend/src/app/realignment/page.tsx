"use client";

import React, { useState } from 'react';
import {
  UploadCloud,
  Map,
  FileSpreadsheet,
  CheckCircle,
  AlertCircle,
  Loader2,
  ArrowLeft,
  LogOut,
  Search
} from 'lucide-react';
import axios from 'axios';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { useRouter } from 'next/navigation';
import LogoutModal from '@/components/LogoutModal';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export default function Realignment() {
  const router = useRouter();

  // Shared state
  const [file, setFile] = useState<File | null>(null);
  const [numClusters, setNumClusters] = useState<number>(50);

  // Mode switch state
  const [activeMode, setActiveMode] = useState<string>('standard');

  // Standard mode state
  const [splitStrategy, setSplitStrategy] = useState<string>("kmeans");

  // Advanced mode state
  const [stabilityWeight, setStabilityWeight] = useState<number>(0.5);
  const [availableTerritories, setAvailableTerritories] = useState<number[]>([]);
  const [lockedTerritories, setLockedTerritories] = useState<number[]>([]);

  // UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  // NEW: State for alignment comparison table
  const [comparisonData, setComparisonData] = useState<any[] | null>(null);
  const [selectedTerritory, setSelectedTerritory] = useState<any | null>(null);
  const [zipSearchQuery, setZipSearchQuery] = useState<string>("");

  // Get all unique market data keys from the selected territory's zip codes
  const marketDataKeys = React.useMemo(() => {
    if (!selectedTerritory?.zip_codes || selectedTerritory.zip_codes.length === 0) return [];
    const keysSet = new Set<string>();
    selectedTerritory.zip_codes.forEach((zip: any) => {
      if (zip.market_data) {
        Object.keys(zip.market_data).forEach(key => keysSet.add(key));
      }
    });
    return Array.from(keysSet);
  }, [selectedTerritory]);

  const filteredZips = React.useMemo(() => {
    if (!selectedTerritory?.zip_codes) return [];
    const query = zipSearchQuery.toLowerCase().trim();
    if (!query) return selectedTerritory.zip_codes;
    return selectedTerritory.zip_codes.filter((zip: any) =>
      zip.zip_code.toLowerCase().includes(query) ||
      zip.city.toLowerCase().includes(query)
    );
  }, [selectedTerritory, zipSearchQuery]);

  const handleNavigation = (path: string) => {
    setNavigatingTo(path);
    router.push(path);
  };

  const handleLogout = () => {
    setShowLogoutModal(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      setError(null);

      const fileName = selectedFile.name.toLowerCase();

      const processData = (data: any[]) => {
        const uniqueIds = new Set<number>();
        data.forEach((row: any) => {
          if (row['Cluster_ID_Original'] !== undefined) {
            const id = parseInt(row['Cluster_ID_Original'], 10);
            if (!isNaN(id)) {
              uniqueIds.add(id);
            }
          }
        });
        const sortedIds = Array.from(uniqueIds).sort((a, b) => a - b);
        setAvailableTerritories(sortedIds);
        setLockedTerritories([]); // reset locked when new file uploaded
      };

      if (fileName.endsWith('.csv')) {
        Papa.parse(selectedFile, {
          header: true,
          skipEmptyLines: true,
          complete: (results) => {
            processData(results.data);
          },
          error: (err) => {
            console.error("Error parsing CSV:", err);
          }
        });
      } else if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
        try {
          const buffer = await selectedFile.arrayBuffer();
          const workbook = XLSX.read(buffer, { type: 'array' });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          const jsonData = XLSX.utils.sheet_to_json(worksheet);
          processData(jsonData);
        } catch (err) {
          console.error("Error parsing Excel:", err);
        }
      }
    }
  };

  const toggleLockedTerritory = (id: number) => {
    setLockedTerritories((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
    );
  };

  const handleSubmit = async () => {
    if (!file) {
      setError("Please upload a file first.");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);
    formData.append("target_k", numClusters.toString());

    let url = '';
    const envApiUrl = process.env.NEXT_PUBLIC_API_URL;
    const api = (envApiUrl && envApiUrl !== 'undefined') ? envApiUrl : 'http://127.0.0.1:8000';

    if (activeMode === 'standard') {
      formData.append("stability_weight", stabilityWeight.toString());
      url = `${api}/realign`;
    } else {
      formData.append("stability_weight", stabilityWeight.toString());
      formData.append("locked_territories", lockedTerritories.join(','));
      url = `${api}/realign_advanced`;
    }

    try {
      setLoading(true);
      setError(null);
      setSuccessMsg(null);
      setComparisonData(null);
      setSelectedTerritory(null);
      setZipSearchQuery("");

      const response = await axios.post(url, formData);

      if (response.data && response.data.success) {
        // Decode base64 ZIP payload
        const binaryString = window.atob(response.data.zip_data);
        const len = binaryString.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: 'application/zip' });

        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.setAttribute('download', 'realigned_output.zip');
        document.body.appendChild(link);
        link.click();
        link.remove();

        setComparisonData(response.data.comparison || []);
        setSuccessMsg("Successfully generated Incremental Realignment Maps & Excel.");
      } else {
        setError(response.data?.error || "Failed to process request. Ensure file has 'Cluster_ID_Original' and 'base_ratio_sum'.");
      }
    } catch (err: any) {
      console.error(err);
      setError("Failed to process request. Ensure file has 'Cluster_ID_Original' and 'base_ratio_sum'.");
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
                Upload Existing Alignment Data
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
                        <p className="text-xs text-slate-400">Must contain Cluster_ID_Original & base_ratio_sum</p>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Top-Level Tab UI */}
            <div className="flex space-x-8 border-b border-slate-200">
              <button
                className={cn(
                  "py-4 px-2 text-sm font-semibold transition-all border-b-2",
                  activeMode === 'standard'
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
                )}
                onClick={() => setActiveMode('standard')}
              >
                Standard Realignment
              </button>
              <button
                className={cn(
                  "py-4 px-2 text-sm font-semibold transition-all border-b-2",
                  activeMode === 'advanced'
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
                )}
                onClick={() => setActiveMode('advanced')}
              >
                Advanced Realignment
              </button>
            </div>

            <section className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <h2 className="text-lg font-semibold mb-6 flex items-center gap-2">
                <span className="flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-xs text-slate-600">2</span>
                Realignment Configuration
              </h2>

              {activeMode === 'standard' ? (
                <>
                  <div className="mb-8">
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Target Number of Territories (New K)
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
                      If you increase this, heavy territories (&gt;1250) will be split. If decreased, light territories will be merged.
                    </p>
                  </div>

                  <div className="h-px bg-slate-100 my-6" />

                  <div className="mb-8">
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Stability Weight
                    </label>
                    <div className="flex items-center gap-4">
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={stabilityWeight}
                        onChange={(e) => setStabilityWeight(Number(e.target.value))}
                        className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                      />
                      <input
                        type="number"
                        min="0"
                        max="1"
                        step="0.05"
                        value={stabilityWeight}
                        onChange={(e) => setStabilityWeight(Number(e.target.value))}
                        className="w-20 p-2 border border-slate-300 rounded-md text-center font-bold text-blue-600"
                      />
                    </div>
                    <div className="flex justify-between text-xs text-slate-500 mt-2 font-medium">
                      <span>0.0 </span>
                      <span>1.0 </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-3">
                      * Higher values strictly protect the baseline map. Lower values redraw lines to perfectly equal workloads.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="mb-8">
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Target Number of Territories (New K)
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
                      If you increase this, heavy territories (&gt;1250) will be split. If decreased, light territories will be merged.
                    </p>
                  </div>

                  <div className="h-px bg-slate-100 my-6" />

                  <div className="mb-8">
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Stability Weight
                    </label>
                    <div className="flex items-center gap-4">
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={stabilityWeight}
                        onChange={(e) => setStabilityWeight(Number(e.target.value))}
                        className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                      />
                      <input
                        type="number"
                        min="0"
                        max="1"
                        step="0.05"
                        value={stabilityWeight}
                        onChange={(e) => setStabilityWeight(Number(e.target.value))}
                        className="w-20 p-2 border border-slate-300 rounded-md text-center font-bold text-blue-600"
                      />
                    </div>
                    <div className="flex justify-between text-xs text-slate-500 mt-2 font-medium">
                      <span>0.0 </span>
                      <span>1.0 </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-3">
                      * Higher values strictly protect the baseline map. Lower values redraw lines to perfectly equal workloads.
                    </p>
                  </div>

                  <div className="h-px bg-slate-100 my-6" />

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Territory Protection
                    </label>
                    <p className="text-xs text-slate-500 mb-4">
                      Select territories to lock. Locked territories will not be modified during realignment.
                    </p>
                    {availableTerritories.length > 0 ? (
                      <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto p-2 border border-slate-200 rounded-lg">
                        {availableTerritories.map((id) => (
                          <button
                            key={id}
                            onClick={() => toggleLockedTerritory(id)}
                            className={cn(
                              "px-3 py-1.5 text-sm font-medium rounded-md transition-colors",
                              lockedTerritories.includes(id)
                                ? "bg-blue-600 text-white shadow-sm"
                                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                            )}
                          >
                            Territory {id}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="text-sm text-slate-500 italic p-4 bg-slate-50 rounded-lg border border-slate-100 text-center">
                        Upload a file to view available territories.
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="bg-slate-900 text-white rounded-xl shadow-lg p-6">
              <h3 className="text-lg font-medium mb-4">Ready to Realign</h3>

              <div className="space-y-4">
                <div className="flex justify-between items-center text-sm text-slate-300 border-b border-slate-700 pb-2">
                  <span>File Status</span>
                  <span className={file ? "text-green-400 font-medium" : "text-slate-500"}>
                    {file ? "Ready" : "Waiting"}
                  </span>
                </div>

                {activeMode === 'standard' ? (
                  <>
                    <div className="flex justify-between items-center text-sm text-slate-300 border-b border-slate-700 pb-2">
                      <span>Stability Threshold</span>
                      <span className="text-white font-mono bg-slate-800 px-2 py-1 rounded">
                        {(stabilityWeight * 100).toFixed(0)}%
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between items-center text-sm text-slate-300 border-b border-slate-700 pb-2">
                      <span>Stability Threshold</span>
                      <span className="text-white font-mono bg-slate-800 px-2 py-1 rounded">
                        {(stabilityWeight * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-sm text-slate-300 border-b border-slate-700 pb-2">
                      <span>Locked Territories</span>
                      <span className="text-white font-mono bg-slate-800 px-2 py-1 rounded">
                        {lockedTerritories.length}
                      </span>
                    </div>
                  </>
                )}

                <div className="flex justify-between items-center text-sm text-slate-300 pb-2">
                  <span>Target Territories</span>
                  <span className="text-white font-mono bg-slate-800 px-2 py-1 rounded">
                    K = {numClusters}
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

            <section className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <h2 className="text-lg font-semibold mb-6 flex items-center gap-2">
                <span className="flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-xs text-slate-600">3</span>
                Execute Realignment
              </h2>

              <button
                onClick={handleSubmit}
                disabled={loading || !file}
                className="group relative w-full flex items-center justify-center gap-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white py-4 rounded-xl font-semibold shadow-md transition-all active:scale-[0.98]"
              >
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Map className="w-5 h-5 group-hover:scale-110 transition-transform" />
                )}
                Realign & Download
              </button>
            </section>
          </div>
        </div>

        {comparisonData && comparisonData.length > 0 && (
          <>
            <section className="mt-8 bg-white rounded-xl shadow-sm border border-slate-200 p-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
                <div>
                  <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                    <FileSpreadsheet className="w-5.5 h-5.5 text-blue-600" />
                    Territory Workload Shift Comparison
                  </h2>
                  <p className="text-sm text-slate-500">
                    Detailed analysis of workload shifts (HCP counts) per territory. Click on a row to view ZIP code breakdown.
                  </p>
                </div>
                <div className="flex gap-4">
                  <div className="bg-slate-50 border border-slate-200 px-4 py-2 rounded-xl text-center">
                    <span className="block text-xs text-slate-400 font-semibold uppercase tracking-wider">Total Territories</span>
                    <span className="text-lg font-bold text-slate-700">{comparisonData.length}</span>
                  </div>
                  <div className="bg-blue-50/50 border border-blue-100 px-4 py-2 rounded-xl text-center">
                    <span className="block text-xs text-blue-400 font-semibold uppercase tracking-wider">Disrupted Territories</span>
                    <span className="text-lg font-bold text-blue-700">
                      {comparisonData.filter(row => Number(row.HCP_Change) !== 0).length}
                    </span>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <div className="max-h-96 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-200">
                  <table className="w-full text-sm text-left text-slate-600">
                    <thead className="text-xs uppercase bg-slate-50 text-slate-700 sticky top-0 border-b border-slate-200 z-10">
                      <tr>
                        <th scope="col" className="px-6 py-3.5 font-semibold text-slate-500">Territory Name</th>
                        <th scope="col" className="px-6 py-3.5 text-right font-semibold text-slate-500">Previous ZIPs</th>
                        <th scope="col" className="px-6 py-3.5 text-right font-semibold text-slate-500">New ZIPs</th>
                        {/* <th scope="col" className="px-6 py-3.5 text-right font-semibold text-slate-500">HCP Change</th> */}
                        <th scope="col" className="px-6 py-3.5 text-right font-semibold text-slate-500">Percent Change</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {comparisonData.map((row, idx) => {
                        const isPositive = Number(row.HCP_Change) > 0;
                        const isNegative = Number(row.HCP_Change) < 0;
                        const pctVal = Number(row.Percent_Change);
                        const isSelected = selectedTerritory?.Territory_ID === row.Territory_ID;

                        return (
                          <tr
                            key={idx}
                            onClick={() => {
                              setSelectedTerritory(isSelected ? null : row);
                              setZipSearchQuery("");
                            }}
                            className={cn(
                              "cursor-pointer transition-colors border-l-4",
                              isSelected
                                ? "bg-blue-50/70 hover:bg-blue-50 border-l-blue-600"
                                : "hover:bg-slate-50/60 border-l-transparent"
                            )}
                          >
                            <td className="px-6 py-4 font-semibold text-slate-800">
                              {row.Territory_Name || `Territory ${row.Territory_ID}`}
                            </td>
                            <td className="px-6 py-4 text-right font-mono text-slate-600">
                              {Number(row.Original_HCPs).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                            </td>
                            <td className="px-6 py-4 text-right font-mono text-slate-600">
                              {Number(row.New_HCPs).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                            </td>
                            {/* <td className={`px-6 py-4 text-right font-mono font-medium ${
                              isPositive ? "text-emerald-600" : isNegative ? "text-rose-600" : "text-slate-500"
                            }`}>
                              {changeVal > 0 ? `+${changeVal.toLocaleString(undefined, { minimumFractionDigits: 5, maximumFractionDigits: 5 })}` : changeVal.toLocaleString(undefined, { minimumFractionDigits: 5, maximumFractionDigits: 5 })}
                            </td> */}
                            <td className="px-6 py-4 text-right">
                              <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold font-mono ${isPositive
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                                : isNegative
                                  ? "bg-rose-50 text-rose-700 border border-rose-100"
                                  : "bg-slate-50 text-slate-600 border border-slate-200"
                                }`}>
                                {pctVal > 0 ? `+${pctVal.toFixed(2)}%` : `${pctVal.toFixed(2)}%`}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {selectedTerritory && (
              <section className="mt-8 bg-white rounded-xl shadow-lg border border-slate-200 p-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 border-b border-slate-100 pb-4">
                  <div>/''
                    <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                      <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-50 text-blue-600 text-sm font-semibold">
                        {selectedTerritory.Territory_ID}
                      </span>
                      {selectedTerritory.Territory_Name || `Territory ${selectedTerritory.Territory_ID}`} Details
                    </h2>
                    <p className="text-sm text-slate-500">
                      Detailed list of ZIP codes assigned to this territory.
                    </p>
                  </div>

                  <div className="relative w-full md:w-64">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search ZIP code or city..."
                      value={zipSearchQuery}
                      onChange={(e) => setZipSearchQuery(e.target.value)}
                      className="pl-9 pr-4 py-2 w-full border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all placeholder:text-slate-400"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <div className="max-h-96 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-200">
                    <table className="w-full table-fixed text-sm text-center text-slate-600">
                      <thead className="text-xs uppercase bg-slate-50 text-slate-700 sticky top-0 border-b border-slate-200 z-10">
                        <tr>
                          <th scope="col" className="px-6 py-3.5 text-center font-semibold text-slate-500">ZIP Code</th>
                          <th scope="col" className="px-6 py-3.5 text-center font-semibold text-slate-500">City</th>
                          {marketDataKeys.map((key) => (
                            <th key={key} scope="col" className="px-6 py-3.5 text-center font-semibold text-slate-500">
                              {key}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredZips.length > 0 ? (
                          filteredZips.map((zip: any, zipIdx: number) => (
                            <tr key={zipIdx} className="hover:bg-slate-50/50 transition-colors">
                              <td className="px-6 py-4 text-center font-mono font-bold text-slate-800">
                                {zip.zip_code}
                              </td>
                              <td className="px-6 py-4 text-center font-medium text-slate-600">
                                {zip.city}
                              </td>
                              {marketDataKeys.map((key) => {
                                const val = zip.market_data?.[key];
                                return (
                                  <td key={key} className="px-6 py-4 text-center font-mono text-slate-600">
                                    {val !== null && val !== undefined
                                      ? typeof val === 'number'
                                        ? val.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })
                                        : String(val)
                                      : '-'}
                                  </td>
                                );
                              })}
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={2 + marketDataKeys.length} className="px-6 py-12 text-center text-slate-500 italic bg-slate-50/50">
                              No ZIP codes found matching &quot;{zipSearchQuery}&quot;
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="mt-4 flex justify-between items-center text-xs text-slate-400 font-medium">
                  <span>Showing {filteredZips.length} of {selectedTerritory.zip_codes?.length || 0} ZIP codes</span>
                  {/* <span>Total Territory Workload: <span className="font-bold text-slate-600">{Number(selectedTerritory.zip_codes?.reduce((acc: number, z: any) => acc + (z.hcp_count || 0), 0) || 0).toLocaleString()} HCPs</span></span> */}
                </div>
              </section>
            )}
          </>
        )}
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