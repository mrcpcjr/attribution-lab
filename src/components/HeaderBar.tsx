import React from 'react';
import { FileDown } from 'lucide-react';

interface HeaderBarProps {
  hasTrack: boolean;
  onExportClick: () => void;
  onNavigate: (sectionId: string) => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  hasTrack,
  onExportClick,
  onNavigate,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#07090E]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        >
          Attribution Lab
        </a>

        <nav
          aria-label="Workspace sections"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400"
        >
          <button
            type="button"
            onClick={() => onNavigate('inspector-stage')}
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Inspector
          </button>
          <button
            type="button"
            onClick={() => onNavigate('evidence-timeline')}
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Timeline
          </button>
          <button
            type="button"
            onClick={() => onNavigate('analysis-modes')}
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Compare
          </button>
          <button
            type="button"
            onClick={() => onNavigate('methodology-limitations')}
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Methodology
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onExportClick}
            disabled={!hasTrack}
            className="inline-flex items-center gap-2 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:border-slate-800 disabled:bg-slate-900 disabled:text-slate-500 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
            Export Report
          </button>
        </div>
      </div>
    </header>
  );
};
