"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Map, ArrowRight, Loader2, BarChart3 } from "lucide-react";

const options = [
  {
    href: "/dashboard",
    title: "Terrisense",
    description: "Design and optimize sales territories with map-based visual output.",
    icon: Map,
    tag: "Mapping",
  },
  {
    href: "/realignment",
    title: "Realignment",
    description: "Incrementally update existing alignments, split or merge territories with stability controls.",
    icon: BarChart3,
    tag: "Optimization",
  },
  {
    href: "/sizing",
    title: "Sizing",
    description: "Run the healthcare sizing model and generate affordable coverage decile analysis.",
    icon: Activity,
    tag: "Analytics",
  },
];

export default function SelectionPage() {
  const router = useRouter();
  const [loadingPath, setLoadingPath] = useState<string | null>(null);

  const handleNavigation = (href: string) => {
    setLoadingPath(href);
    router.push(href);
  };

  return (
    <main className="min-h-screen font-sans bg-[#f0f4ff]">

      {/* ── Top Header ─────────────────────────────────────────── */}
      <header className="bg-white border-b border-blue-200 px-8 py-3 sticky top-0 z-10 shadow-sm">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/images/Logo.png" alt="ProcDNA" className="h-10 w-auto" />
            <div className="w-px h-7 bg-blue-100" />
            <img src="/images/T_logo.png" alt="Terrisense" className="h-10 w-auto" />
          </div>
          <span className="text-xs font-bold text-blue-700 tracking-widest uppercase">
            Analytics Suite
          </span>
        </div>
      </header>

      {/* ── Hero Section ───────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto px-8 pt-16 pb-10">

        {/* Page heading */}
        <div className="mb-12">
          <div className="inline-flex items-center gap-2 bg-blue-100 border border-blue-300 text-blue-800 text-xs font-semibold px-3 py-1.5 rounded-full mb-5">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-700 animate-pulse" />
            ProcDNA · Terrisense Platform
          </div>
          <h1 className="text-5xl font-bold tracking-tight text-slate-900 mb-3">
            Choose a{" "}
            <span className="text-blue-800">Workspace</span>
          </h1>
          <p className="text-lg text-slate-500 max-w-xl">
            Select a module to get started with territory design, realignment, or healthcare sizing.
          </p>
        </div>

        {/* ── Module Cards ───────────────────────────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {options.map((option) => {
            const Icon = option.icon;
            const isLoading = loadingPath === option.href;
            return (
              <button
                key={option.href}
                onClick={() => handleNavigation(option.href)}
                disabled={loadingPath !== null}
                className={`group relative bg-white rounded-2xl border border-blue-200 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 text-left overflow-hidden flex flex-col ${
                  loadingPath !== null && !isLoading ? "opacity-40 pointer-events-none" : ""
                }`}
              >
                {/* Blue accent top bar */}
                <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 to-blue-900" />

                <div className="p-7 flex flex-col flex-1">
                  {/* Icon + Tag row */}
                  <div className="flex items-center justify-between mb-6">
                    <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
                      <Icon className="w-6 h-6" />
                    </div>
                    <span className="text-[11px] font-bold uppercase tracking-widest text-blue-700 bg-blue-100 border border-blue-200 rounded-full px-2.5 py-1">
                      {option.tag}
                    </span>
                  </div>

                  {/* Title + Description */}
                  <h2 className="text-xl font-bold text-slate-900 mb-2">{option.title}</h2>
                  <p className="text-sm text-slate-500 leading-relaxed flex-1">{option.description}</p>

                  {/* Footer CTA */}
                  <div className="mt-8 flex items-center gap-2 text-sm font-semibold text-blue-700">
                    {isLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                        <span className="text-blue-600">Opening...</span>
                      </>
                    ) : (
                      <>
                        <span>Open {option.title}</span>
                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform duration-200" />
                      </>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </main>
  );
}
