'use client';

import React, { useCallback, useState } from 'react';
import { validateExcelHeaders } from '@/lib/validation';
import { UploadCloud, File as FileIcon, XCircle, CheckCircle2 } from 'lucide-react';

interface FileUploadProps {
  onFileSelect: (file: File | null) => void;
  file?: File | null;
}

export default function FileUpload({ onFileSelect, file }: FileUploadProps) {
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(file || null);

  React.useEffect(() => {
    setSelectedFile(file || null);
  }, [file]);
  const [error, setError] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const processFile = async (file: File) => {
    if (!file.name.match(/\.(xls|xlsx|csv)$/i)) {
      setError('Please upload a valid Excel or CSV file.');
      setSelectedFile(null);
      onFileSelect(null);
      return;
    }

    setIsValidating(true);
    setError(null);
    setSelectedFile(file);

    const result = await validateExcelHeaders(file);
    
    setIsValidating(false);

    if (!result.isValid) {
      setError(result.error || 'Invalid file format');
      onFileSelect(null);
    } else {
      setError(null);
      onFileSelect(file);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  return (
    <div className="w-full">
      <div
        className={`relative flex flex-col items-center justify-center w-full p-8 border-2 border-dashed rounded-xl transition-colors ${
          dragActive ? 'border-blue-500 bg-blue-50/50' : 'border-slate-300 bg-slate-50 hover:bg-slate-100'
        }`}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
      >
        <input
          type="file"
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          accept=".xlsx, .xls, .csv"
          onChange={handleChange}
        />
        <UploadCloud className="w-12 h-12 text-slate-400 mb-4" />
        <p className="mb-2 text-sm text-slate-600">
          <span className="font-semibold text-blue-600">Click to upload</span> or drag and drop
        </p>
        <p className="text-xs text-slate-500">Excel files only (.xlsx, .xls)</p>
      </div>

      {selectedFile && (
        <div className={`mt-4 p-4 rounded-lg flex items-center justify-between border ${error ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'}`}>
          <div className="flex items-center space-x-3">
            <FileIcon className={`w-8 h-8 ${error ? 'text-red-500' : 'text-emerald-500'}`} />
            <div>
              <p className="text-sm font-medium text-slate-700">{selectedFile.name}</p>
              <p className="text-xs text-slate-500">{(selectedFile.size / 1024 / 1024).toFixed(2)} MB</p>
            </div>
          </div>
          <div>
            {isValidating ? (
              <span className="text-sm text-slate-500 animate-pulse">Validating...</span>
            ) : error ? (
              <XCircle className="w-6 h-6 text-red-500" />
            ) : (
              <CheckCircle2 className="w-6 h-6 text-emerald-500" />
            )}
          </div>
        </div>
      )}
      
      {error && !isValidating && (
        <p className="mt-2 text-sm text-red-600 font-medium bg-red-50 p-3 rounded-md">{error}</p>
      )}
    </div>
  );
}
