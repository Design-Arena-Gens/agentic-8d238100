'use client';

import Image from 'next/image';
import { useCallback, useEffect, useMemo, useState } from 'react';

type Provider = 'veo-3' | 'sora-2';

type GenerationStatus = 'queued' | 'in-progress' | 'complete' | 'failed';

type VideoJob = {
  id: string;
  prompt: string;
  model: Provider;
  aspectRatio: string;
  duration: number;
  stylePreset: string;
  status: GenerationStatus;
  createdAt: number;
  updatedAt: number;
  videoUrl?: string;
  thumbUrl?: string;
  errorMessage?: string;
  autoDownload: boolean;
};

const STORAGE_KEY = 'agentic-video-jobs';

const DEFAULT_STYLE_PRESETS = [
  'Cinematic Realism',
  'Anime Motion',
  '3D Render',
  'Dynamic Sports',
  'Documentary',
];

const PLACEHOLDER_THUMBS: Record<Provider, string> = {
  'veo-3': 'https://images.unsplash.com/photo-1526318896980-cf78c088247c?auto=format&fit=crop&w=800&q=80',
  'sora-2': 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=800&q=80',
};

export default function HomePage() {
  const [promptInput, setPromptInput] = useState('');
  const [batchPrompts, setBatchPrompts] = useState('');
  const [model, setModel] = useState<Provider>('veo-3');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [duration, setDuration] = useState(10);
  const [stylePreset, setStylePreset] = useState(DEFAULT_STYLE_PRESETS[0]);
  const [autoDownload, setAutoDownload] = useState(true);
  const [jobs, setJobs] = useState<VideoJob[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [filters, setFilters] = useState({ model: 'all', status: 'all' });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as VideoJob[];
      setJobs(parsed);
    } catch (error) {
      console.error('Failed to parse saved jobs', error);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(jobs));
  }, [jobs]);

  const filteredJobs = useMemo(() => {
    return jobs.filter((job) => {
      const modelMatches = filters.model === 'all' || job.model === filters.model;
      const statusMatches = filters.status === 'all' || job.status === filters.status;
      return modelMatches && statusMatches;
    });
  }, [jobs, filters]);

  const enqueueJob = useCallback((job: VideoJob) => {
    setJobs((prev) => [job, ...prev]);
  }, []);

  const updateJob = useCallback((id: string, updater: (job: VideoJob) => VideoJob) => {
    setJobs((prev) => prev.map((item) => (item.id === id ? updater(item) : item)));
  }, []);

  const createJobPayload = (prompt: string): VideoJob => ({
    id: crypto.randomUUID(),
    prompt,
    model,
    aspectRatio,
    duration,
    stylePreset,
    status: 'queued',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    autoDownload,
  });

  const triggerDownload = useCallback((job: VideoJob, url: string) => {
    if (!job.autoDownload) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = `${job.model}-${job.id}.mp4`;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, []);

  const runGeneration = useCallback(async (job: VideoJob) => {
    updateJob(job.id, (current) => ({ ...current, status: 'in-progress', updatedAt: Date.now() }));
    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: job.prompt,
          model: job.model,
          aspectRatio: job.aspectRatio,
          duration: job.duration,
          stylePreset: job.stylePreset,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: response.statusText }));
        throw new Error(errorData.message || 'Failed to generate video');
      }

      const payload = (await response.json()) as {
        videoUrl: string;
        thumbUrl?: string;
        jobId?: string;
      };

      updateJob(job.id, (current) => ({
        ...current,
        status: 'complete',
        updatedAt: Date.now(),
        videoUrl: payload.videoUrl,
        thumbUrl: payload.thumbUrl ?? PLACEHOLDER_THUMBS[current.model],
      }));

      triggerDownload(job, payload.videoUrl);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      updateJob(job.id, (current) => ({
        ...current,
        status: 'failed',
        updatedAt: Date.now(),
        errorMessage: message,
        thumbUrl: PLACEHOLDER_THUMBS[current.model],
      }));
    }
  }, [triggerDownload, updateJob]);

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!promptInput.trim() && !batchPrompts.trim()) {
      return;
    }

    setIsSubmitting(true);

    const prompts: string[] = [];

    if (promptInput.trim()) {
      prompts.push(promptInput.trim());
    }

    if (batchPrompts.trim()) {
      const lines = batchPrompts
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      prompts.push(...lines);
    }

    try {
      for (const prompt of prompts) {
        const job = createJobPayload(prompt);
        enqueueJob(job);
        // run sequentially to avoid rate limits
        // eslint-disable-next-line no-await-in-loop
        await runGeneration(job);
      }
    } finally {
      setIsSubmitting(false);
      setPromptInput('');
      setBatchPrompts('');
    }
  };

  const exportHistory = () => {
    const blob = new Blob([JSON.stringify(jobs, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'agentic-video-history.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const formatDateTime = (timestamp: number) =>
    new Intl.DateTimeFormat('en', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(timestamp);

  return (
    <main style={{ minHeight: '100vh', padding: '48px 24px', maxWidth: 1200, margin: '0 auto' }}>
      <header style={{ marginBottom: 48 }}>
        <p style={{ margin: 0, textTransform: 'uppercase', letterSpacing: 4, fontSize: 12, color: '#38bdf8' }}>
          Automation Agent
        </p>
        <h1 style={{ margin: '8px 0', fontSize: 48, fontWeight: 700 }}>
          Multi-Model AI Video Generator
        </h1>
        <p style={{ maxWidth: 720, lineHeight: 1.6, color: '#cbd5f5' }}>
          Orchestrate video generation workflows across Veo 3 and Sora 2. Queue batches, auto-download
          deliverables, and keep a persistent log of every render without leaving the browser.
        </p>
      </header>

      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
          gap: 32,
          alignItems: 'start',
          marginBottom: 48,
        }}
      >
        <form
          onSubmit={onSubmit}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            background: 'rgba(15, 23, 42, 0.8)',
            borderRadius: 16,
            padding: 24,
            border: '1px solid rgba(59, 130, 246, 0.2)',
            boxShadow: '0 20px 60px -24px rgba(59, 130, 246, 0.45)',
          }}
        >
          <div>
            <label htmlFor="prompt" style={{ fontWeight: 600, display: 'block', marginBottom: 8 }}>
              Primary prompt
            </label>
            <textarea
              id="prompt"
              value={promptInput}
              onChange={(event) => setPromptInput(event.target.value)}
              placeholder="Describe the scene, motion, and camera dynamics."
              rows={4}
              style={{
                width: '100%',
                resize: 'vertical',
                padding: 12,
                borderRadius: 12,
                border: '1px solid rgba(148, 163, 184, 0.4)',
                background: 'rgba(15, 23, 42, 0.6)',
                color: '#f8fafc',
              }}
              required={!batchPrompts.trim()}
            />
          </div>

          <div>
            <label htmlFor="batch" style={{ fontWeight: 600, display: 'block', marginBottom: 8 }}>
              Batch prompt list (optional)
            </label>
            <textarea
              id="batch"
              value={batchPrompts}
              onChange={(event) => setBatchPrompts(event.target.value)}
              placeholder={`One prompt per line. Each entry will trigger a new render with the shared settings.\nExample:\nHyper-lapse through a neon-drenched Tokyo alley at midnight\nAerial shot of bioluminescent rainforest canopy in motion`}
              rows={5}
              style={{
                width: '100%',
                resize: 'vertical',
                padding: 12,
                borderRadius: 12,
                border: '1px solid rgba(148, 163, 184, 0.4)',
                background: 'rgba(15, 23, 42, 0.4)',
                color: '#f8fafc',
              }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 16 }}>
            <div>
              <label htmlFor="model" style={{ fontWeight: 600, display: 'block', marginBottom: 8 }}>
                Model
              </label>
              <select
                id="model"
                value={model}
                onChange={(event) => setModel(event.target.value as Provider)}
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: '1px solid rgba(148, 163, 184, 0.4)',
                  background: 'rgba(15, 23, 42, 0.6)',
                  color: '#f8fafc',
                }}
              >
                <option value="veo-3">Veo 3</option>
                <option value="sora-2">Sora 2</option>
              </select>
            </div>

            <div>
              <label htmlFor="duration" style={{ fontWeight: 600, display: 'block', marginBottom: 8 }}>
                Duration (seconds)
              </label>
              <input
                id="duration"
                type="number"
                min={4}
                max={120}
                value={duration}
                onChange={(event) => setDuration(Number(event.target.value))}
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: '1px solid rgba(148, 163, 184, 0.4)',
                  background: 'rgba(15, 23, 42, 0.6)',
                  color: '#f8fafc',
                }}
              />
            </div>

            <div>
              <label htmlFor="ratio" style={{ fontWeight: 600, display: 'block', marginBottom: 8 }}>
                Aspect ratio
              </label>
              <select
                id="ratio"
                value={aspectRatio}
                onChange={(event) => setAspectRatio(event.target.value)}
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: '1px solid rgba(148, 163, 184, 0.4)',
                  background: 'rgba(15, 23, 42, 0.6)',
                  color: '#f8fafc',
                }}
              >
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
                <option value="1:1">1:1</option>
                <option value="2.39:1">2.39:1</option>
              </select>
            </div>

            <div>
              <label htmlFor="style" style={{ fontWeight: 600, display: 'block', marginBottom: 8 }}>
                Style preset
              </label>
              <select
                id="style"
                value={stylePreset}
                onChange={(event) => setStylePreset(event.target.value)}
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: '1px solid rgba(148, 163, 184, 0.4)',
                  background: 'rgba(15, 23, 42, 0.6)',
                  color: '#f8fafc',
                }}
              >
                {DEFAULT_STYLE_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset}
                  </option>
                ))}
                <option value="Custom">Custom prompt driven</option>
              </select>
            </div>
          </div>

          <label style={{ display: 'flex', gap: 12, alignItems: 'center', cursor: 'pointer', marginTop: 8 }}>
            <input
              type="checkbox"
              checked={autoDownload}
              onChange={(event) => setAutoDownload(event.target.checked)}
              style={{ width: 18, height: 18 }}
            />
            <span>Auto-download each render when ready</span>
          </label>

          <button
            type="submit"
            disabled={isSubmitting}
            style={{
              marginTop: 8,
              padding: '14px 20px',
              borderRadius: 14,
              border: 'none',
              background: isSubmitting ? 'rgba(59, 130, 246, 0.5)' : 'linear-gradient(120deg, #22d3ee, #6366f1)',
              color: '#0f172a',
              fontWeight: 700,
              cursor: isSubmitting ? 'wait' : 'pointer',
              transition: 'transform 0.2s ease'
            }}
          >
            {isSubmitting ? 'Generating...' : 'Launch Generation Workflow'}
          </button>
        </form>

        <aside
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            background: 'rgba(15, 23, 42, 0.6)',
            borderRadius: 16,
            padding: 24,
            border: '1px solid rgba(59, 130, 246, 0.15)',
            minHeight: 320,
          }}
        >
          <div>
            <h2 style={{ margin: '0 0 12px 0', fontSize: 20 }}>Automation insights</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: '#cbd5f5' }}>
              Keep batches organized with filters, export your production log, and let the agent download
              deliverables as soon as they render. Everything persists locally, so refreshing doesn&apos;t reset your
              progress.
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 12,
              background: 'rgba(30, 41, 59, 0.6)',
              borderRadius: 12,
              padding: 16,
              border: '1px solid rgba(148, 163, 184, 0.2)',
            }}
          >
            <div>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: 12 }}>Completed</p>
              <p style={{ margin: 4, fontSize: 28, fontWeight: 700 }}>
                {jobs.filter((job) => job.status === 'complete').length}
              </p>
            </div>
            <div>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: 12 }}>In flight</p>
              <p style={{ margin: 4, fontSize: 28, fontWeight: 700 }}>
                {jobs.filter((job) => job.status === 'queued' || job.status === 'in-progress').length}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 12 }}>
            <button
              type="button"
              onClick={exportHistory}
              style={{
                flex: 1,
                padding: '12px 16px',
                borderRadius: 12,
                border: '1px solid rgba(148, 163, 184, 0.4)',
                background: 'rgba(30, 41, 59, 0.6)',
                color: '#f8fafc',
                cursor: 'pointer',
              }}
            >
              Export history
            </button>
            <button
              type="button"
              onClick={() => setJobs([])}
              style={{
                padding: '12px 16px',
                borderRadius: 12,
                border: '1px solid rgba(248, 113, 113, 0.4)',
                background: 'rgba(127, 29, 29, 0.6)',
                color: '#fee2e2',
                cursor: 'pointer',
              }}
            >
              Clear log
            </button>
          </div>
        </aside>
      </section>

      <section
        style={{
          background: 'rgba(15, 23, 42, 0.6)',
          borderRadius: 16,
          border: '1px solid rgba(59, 130, 246, 0.15)',
          padding: 24,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
          <div>
            <h2 style={{ margin: '0 0 8px 0', fontSize: 24 }}>Render timeline</h2>
            <p style={{ margin: 0, color: '#cbd5f5' }}>
              Review generation outcomes, monitor active jobs, and redeliver or share links instantly.
            </p>
          </div>

          <div style={{ display: 'flex', gap: 12 }}>
            <select
              value={filters.model}
              onChange={(event) => setFilters((prev) => ({ ...prev, model: event.target.value }))}
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid rgba(148, 163, 184, 0.4)',
                background: 'rgba(15, 23, 42, 0.6)',
                color: '#f8fafc',
              }}
            >
              <option value="all">All models</option>
              <option value="veo-3">Veo 3</option>
              <option value="sora-2">Sora 2</option>
            </select>
            <select
              value={filters.status}
              onChange={(event) => setFilters((prev) => ({ ...prev, status: event.target.value }))}
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid rgba(148, 163, 184, 0.4)',
                background: 'rgba(15, 23, 42, 0.6)',
                color: '#f8fafc',
              }}
            >
              <option value="all">Any status</option>
              <option value="queued">Queued</option>
              <option value="in-progress">In progress</option>
              <option value="complete">Complete</option>
              <option value="failed">Failed</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gap: 16 }}>
          {filteredJobs.length === 0 ? (
            <div
              style={{
                padding: 32,
                borderRadius: 12,
                border: '1px dashed rgba(148, 163, 184, 0.4)',
                textAlign: 'center',
                color: '#94a3b8',
              }}
            >
              No jobs yet. Create a prompt to cue your first render.
            </div>
          ) : (
            filteredJobs.map((job) => (
              <article
                key={job.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '160px minmax(0, 1fr)',
                  gap: 20,
                  padding: 16,
                  borderRadius: 14,
                  border: '1px solid rgba(148, 163, 184, 0.25)',
                  background: 'rgba(30, 41, 59, 0.6)',
                }}
              >
                <div>
                  <div
                    style={{
                      position: 'relative',
                      paddingBottom: '56%',
                      borderRadius: 12,
                      overflow: 'hidden',
                      border: '1px solid rgba(59, 130, 246, 0.25)',
                      background: '#0f172a',
                    }}
                  >
                    {job.status === 'complete' && job.videoUrl ? (
                      <video
                        src={job.videoUrl}
                        controls
                        style={{
                          position: 'absolute',
                          inset: 0,
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                        }}
                      />
                    ) : (
                      <Image
                        src={job.thumbUrl ?? PLACEHOLDER_THUMBS[job.model]}
                        alt={`${job.model} placeholder`}
                        fill
                        sizes="(max-width: 768px) 100vw, 160px"
                        style={{
                          objectFit: 'cover',
                          filter: 'grayscale(40%)',
                          opacity: 0.85,
                        }}
                      />
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '4px 10px',
                          borderRadius: 999,
                          background: job.model === 'veo-3' ? 'rgba(56, 189, 248, 0.2)' : 'rgba(129, 140, 248, 0.2)',
                          color: job.model === 'veo-3' ? '#22d3ee' : '#818cf8',
                          fontSize: 12,
                          textTransform: 'uppercase',
                          letterSpacing: 1.2,
                        }}
                      >
                        {job.model === 'veo-3' ? 'Veo 3' : 'Sora 2'}
                      </span>
                    </div>
                    <strong style={{ color: '#e0f2fe', fontSize: 14 }}>{job.status.toUpperCase()}</strong>
                  </div>

                  <p style={{ margin: 0, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{job.prompt}</p>

                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 13, color: '#94a3b8' }}>
                    <span>Duration: {job.duration}s</span>
                    <span>Aspect: {job.aspectRatio}</span>
                    <span>Style: {job.stylePreset}</span>
                    <span>Created: {formatDateTime(job.createdAt)}</span>
                  </div>

                  {job.status === 'failed' && job.errorMessage && (
                    <p style={{ margin: 0, color: '#f87171' }}>Error: {job.errorMessage}</p>
                  )}

                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
                    {job.videoUrl ? (
                      <>
                        <a
                          href={job.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            padding: '10px 14px',
                            borderRadius: 10,
                            border: '1px solid rgba(56, 189, 248, 0.5)',
                            color: '#38bdf8',
                            textDecoration: 'none',
                            fontWeight: 600,
                          }}
                        >
                          Open video
                        </a>
                        <button
                          type="button"
                          onClick={() => triggerDownload(job, job.videoUrl!)}
                          style={{
                            padding: '10px 14px',
                            borderRadius: 10,
                            border: '1px solid rgba(129, 140, 248, 0.5)',
                            color: '#818cf8',
                            background: 'rgba(79, 70, 229, 0.12)',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Redownload
                        </button>
                      </>
                    ) : (
                      <span style={{ color: '#94a3b8' }}>Awaiting render...</span>
                    )}

                    {(job.status === 'failed' || job.status === 'complete') && (
                      <button
                        type="button"
                        onClick={async () => {
                          const duplicate: VideoJob = {
                            ...job,
                            id: crypto.randomUUID(),
                            status: 'queued',
                            createdAt: Date.now(),
                            updatedAt: Date.now(),
                            videoUrl: undefined,
                            thumbUrl: undefined,
                            errorMessage: undefined,
                          };
                          enqueueJob(duplicate);
                          await runGeneration(duplicate);
                        }}
                        style={{
                          padding: '10px 14px',
                          borderRadius: 10,
                          border: '1px solid rgba(203, 213, 225, 0.5)',
                          background: 'rgba(148, 163, 184, 0.1)',
                          color: '#e2e8f0',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Duplicate job
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      </section>
    </main>
  );
}
