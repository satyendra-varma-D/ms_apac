'use client'

import { useEffect, useRef, type ReactNode } from 'react'

const paths: Record<string, ReactNode> = {
  home: <><path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/></>,
  building: <><rect x="4" y="3" width="13" height="18" rx="1.5"/><path d="M17 10h3v11H4m4-13h1m3 0h1m-5 4h1m3 0h1m-4 9v-5h3v5"/></>,
  chart: <><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 16v-3m5 3V8m5 8v-6"/></>,
  cart: <><path d="M2 4h3l2.6 10.5h11.7L22 7H6"/><circle cx="9" cy="19" r="1.2"/><circle cx="18" cy="19" r="1.2"/></>,
  shield: <><path d="M12 22s8-4 8-11V6l-8-4-8 4v5c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8M10 20a2 2 0 0 0 4 0"/></>,
  globe: <><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></>,
  flask: <><path d="M9 3h6m-5 0v6l-6 10a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2L14 9V3m-7 12h10"/></>,
  bolt: <path d="m13 2-9 12h7l-1 8 10-12h-7z"/>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  chevron: <path d="m9 5 7 7-7 7"/>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></>,
  upload: <><path d="M12 16V3m-5 5 5-5 5 5M4 16v4h16v-4"/></>,
  download: <><path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"/></>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  exit: <><path d="M10 4H4v16h6m-1-8h12m-4-4 4 4-4 4"/></>,
  file: <><path d="M6 3h8l4 4v14H6zm8 0v5h4M9 12h6m-6 4h6"/></>,
  dashboard: <><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/></>,
}
export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} className="shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}
export const panel = 'rounded-xl border border-slate-200 bg-white'
export const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600'
export const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-transparent bg-biz px-4 py-2 text-sm font-semibold text-white hover:bg-[#00558f] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600'
export const input = 'min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-ink'

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'blue' | 'green' | 'amber' | 'neutral' | 'red' }) {
  const tones = { blue: 'bg-blue-50 text-[#005b9d] border-blue-200', green: 'bg-emerald-50 text-emerald-800 border-emerald-200', amber: 'bg-amber-50 text-amber-900 border-amber-200', neutral: 'bg-slate-100 text-slate-700 border-slate-200', red: 'bg-red-50 text-red-800 border-red-200' }
  return <span className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs leading-4 font-semibold ${tones[tone]}`}>{children}</span>
}
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const el = ref.current; el?.showModal(); return () => { el?.close() } }, [])
  return <dialog ref={ref} aria-labelledby="modal-title" onCancel={onClose} className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl overflow-auto rounded-xl border border-slate-200 bg-white p-0 text-ink shadow-2xl backdrop:bg-slate-950/45">
    <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3"><h2 id="modal-title" className="text-xl font-semibold">{title}</h2><button className="grid size-11 shrink-0 place-items-center rounded hover:bg-slate-100" aria-label="Close dialog" onClick={onClose}><Icon name="close" /></button></div>
    <div className="p-5">{children}</div>
  </dialog>
}
export function DataTable({ headers, children }: { headers: string[]; children: ReactNode }) {
  return <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${headers[0]} data table`}><table className="w-full border-collapse text-left text-sm tabular-nums"><thead className="bg-slate-50 text-slate-700"><tr>{headers.map(h => <th key={h} className="whitespace-nowrap border-b border-slate-200 px-4 py-3 font-semibold" scope="col">{h}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 [&>tr>td]:px-4 [&>tr>td]:py-3">{children}</tbody></table></div>
}
