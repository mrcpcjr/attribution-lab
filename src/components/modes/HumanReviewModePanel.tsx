import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { AnnotationCategory, UserAnnotation } from '../../types/analysis';
import { formatTimestamp } from '../../audio/dsp';

interface HumanReviewModePanelProps {
  durationSec: number;
  selectedRegion: { startSec: number; endSec: number } | null;
  currentTimeSec: number;
  annotations: UserAnnotation[];
  onAddAnnotation: (ann: Omit<UserAnnotation, 'id' | 'createdAt'>) => void;
  onUpdateAnnotation: (id: string, note: string, category: AnnotationCategory) => void;
  onDeleteAnnotation: (id: string) => void;
  onJumpToAnnotation: (startSec: number, endSec: number) => void;
}

const CATEGORIES: { value: AnnotationCategory; label: string }[] = [
  { value: 'listening_note', label: 'Listening Note' },
  { value: 'artifact_observation', label: 'Artifact Observation' },
  { value: 'performance_arrangement', label: 'Performance / Arrangement' },
  { value: 'provenance_question', label: 'Provenance Question' },
];

export const HumanReviewModePanel: React.FC<HumanReviewModePanelProps> = ({
  durationSec,
  selectedRegion,
  currentTimeSec,
  annotations,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onJumpToAnnotation,
}) => {
  const [startSec, setStartSec] = useState<number>(0);
  const [endSec, setEndSec] = useState<number>(Math.min(durationSec, 2));
  const [category, setCategory] = useState<AnnotationCategory>('listening_note');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNote, setEditNote] = useState('');
  const [editCategory, setEditCategory] = useState<AnnotationCategory>('listening_note');

  useEffect(() => {
    if (selectedRegion) {
      setStartSec(Number(selectedRegion.startSec.toFixed(2)));
      setEndSec(Number(selectedRegion.endSec.toFixed(2)));
    }
  }, [selectedRegion]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = note.trim();
    if (!trimmed) {
      setFormError('Enter an observation note before saving.');
      return;
    }
    const clampedStart = Math.max(0, Math.min(durationSec, startSec));
    const clampedEnd = Math.max(clampedStart, Math.min(durationSec, endSec));
    setFormError(null);
    onAddAnnotation({
      startSec: clampedStart,
      endSec: clampedEnd,
      category,
      note: trimmed,
    });
    setNote('');
  };

  return (
    <div className="space-y-5">
      <div className="border-b border-slate-800 pb-4">
        <h3 className="text-base font-semibold text-slate-100">
          D. Human Review &amp; Timeline Annotations
        </h3>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          Record qualitative listening notes, transition artifacts, performance details, and open provenance questions tied to exact timestamps.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Annotation Entry Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-100">New Section Annotation</h4>
            <button
              type="button"
              onClick={() => {
                const s = Math.max(0, Number(currentTimeSec.toFixed(2)));
                const e = Math.min(durationSec, Number((s + 1.5).toFixed(2)));
                setStartSec(s);
                setEndSec(e);
              }}
              className="text-xs text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              Use Playhead ({formatTimestamp(currentTimeSec)})
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="mb-1 block text-slate-400">Start (seconds)</span>
              <input
                type="number"
                min={0}
                max={durationSec}
                step={0.05}
                value={startSec}
                onChange={(e) => setStartSec(Number(e.target.value) || 0)}
                className="w-full rounded border border-slate-700 bg-[#0D111A] px-2.5 py-1.5 font-mono tabular-nums text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-slate-400">End (seconds)</span>
              <input
                type="number"
                min={0}
                max={durationSec}
                step={0.05}
                value={endSec}
                onChange={(e) => setEndSec(Number(e.target.value) || 0)}
                className="w-full rounded border border-slate-700 bg-[#0D111A] px-2.5 py-1.5 font-mono tabular-nums text-slate-100"
              />
            </label>
          </div>

          <label className="block text-xs">
            <span className="mb-1 block text-slate-400">Observation Category</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as AnnotationCategory)}
              className="w-full rounded border border-slate-700 bg-[#0D111A] px-2.5 py-2 text-slate-100"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs">
            <span className="mb-1 block text-slate-400">Observation Note</span>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="Describe harmonic continuity, vocal phrasing, transient smear, room tone, or unresolved questions..."
              className="w-full rounded border border-slate-700 bg-[#0D111A] px-3 py-2 text-slate-100 placeholder:text-slate-500"
            />
          </label>

          {formError && (
            <p role="alert" className="text-xs text-rose-300">
              {formError}
            </p>
          )}

          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Save Annotation
          </button>
        </form>

        {/* Recorded Annotations List */}
        <div className="lg:col-span-7 rounded-lg border border-slate-800 bg-[#090D16] p-4">
          <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2">
            <h4 className="text-sm font-semibold text-slate-100">
              Recorded Observations ({annotations.length})
            </h4>
            <span className="text-xs text-slate-400">
              Click timestamp to select region &amp; seek
            </span>
          </div>

          {annotations.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No annotations added yet. Select a region on the waveform or enter timestamps on the left.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {annotations.map((ann) => {
                const isEditing = editingId === ann.id;
                const catLabel =
                  CATEGORIES.find((c) => c.value === ann.category)?.label || ann.category;

                return (
                  <li
                    key={ann.id}
                    className="rounded border border-slate-800 bg-[#0D111A] p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onJumpToAnnotation(ann.startSec, ann.endSec)}
                          className="font-mono tabular-nums text-cyan-300 hover:underline cursor-pointer"
                        >
                          {formatTimestamp(ann.startSec)} – {formatTimestamp(ann.endSec)}
                        </button>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="font-medium text-slate-300">{catLabel}</span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(ann.id);
                            setEditNote(ann.note);
                            setEditCategory(ann.category);
                          }}
                          aria-label={`Edit annotation at ${formatTimestamp(ann.startSec)}`}
                          className="rounded border border-slate-800 p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAnnotation(ann.id)}
                          aria-label={`Delete annotation at ${formatTimestamp(ann.startSec)}`}
                          className="rounded border border-slate-800 p-1 text-slate-400 hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="mt-2.5 space-y-2">
                        <select
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value as AnnotationCategory)}
                          className="w-full rounded border border-slate-700 bg-[#090D16] px-2 py-1.5 text-slate-100"
                        >
                          {CATEGORIES.map((c) => (
                            <option key={c.value} value={c.value}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <textarea
                          rows={2}
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          className="w-full rounded border border-slate-700 bg-[#090D16] px-2 py-1.5 text-slate-100"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (editNote.trim()) {
                                onUpdateAnnotation(ann.id, editNote.trim(), editCategory);
                                setEditingId(null);
                              }
                            }}
                            className="rounded bg-cyan-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-cyan-400 cursor-pointer"
                          >
                            Update
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1.5 leading-relaxed text-slate-200">{ann.note}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
