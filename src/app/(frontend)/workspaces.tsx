'use client'

import { useState, type FormEvent } from 'react'
import {
  approvedSuppliers,
  budgetStatusName,
  checks,
  costSummaryProfiles,
  costTypeSummaries,
  countries,
  evaluateLineItem,
  metrics,
  months,
  pastPOCatalog,
  rates,
  round,
  sites,
  statusName,
  usd,
  validDate,
  type BudgetStatus,
  type CostTypeSummary,
  type Country,
  type Currency,
  type DC,
  type Line,
  type PO,
  type POLineItemDraft,
  type POStatus,
  type Profile,
  type Role,
  type Workspace,
} from '@/lib/bizops'
import { Badge, button, DataTable, Icon, input, Modal, panel, primary } from './ui'

export type SidebarTab = {
  id: string
  label: string
  icon: string
  count?: number
}

export function getRoleTabs(role: Role, workspace: Workspace): SidebarTab[] {
  if (role === 'requester') {
    return [
      { id: 'budget', label: 'Budget', icon: 'chart' },
      { id: 'po', label: 'PO', icon: 'file', count: workspace.pos.length },
    ]
  }
  if (role === 'country') {
    return [{ id: 'budget', label: 'Budget', icon: 'chart' }]
  }
  if (role === 'buy') {
    const openCount = workspace.pos.filter((p) => p.status === 'exception' || p.status === 'ready').length
    return [{ id: 'pos', label: 'POs', icon: 'cart', count: openCount }]
  }
  const approvalCount = workspace.pos.filter((p) => p.status === 'finance' || p.status === 'held').length
  return [
    { id: 'budget', label: 'Budget & MANTIS', icon: 'chart' },
    { id: 'approvals', label: 'PO Approvals', icon: 'shield', count: approvalCount },
  ]
}

type Command = (name: string, args: Record<string, unknown>, success: string) => Promise<boolean>
type SubProps = { workspace: Workspace; profile: Profile; busy: boolean; command: Command }
const date = (s: string) => new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const percent = (delta: number, base: number) => (base ? `${((100 * delta) / base).toFixed(1)}%` : '—')
const stateTone = (status: PO['status']) =>
  status === 'committed' ? 'green' : status === 'held' || status === 'exception' ? 'amber' : 'blue'
const budgetTone = (status: BudgetStatus) =>
  status === 'finance_approved' ? 'green' : status === 'submitted_cfo' ? 'blue' : 'amber'
const groups = <T,>(rows: T[], key: (r: T) => string) => [
  ...rows.reduce((map, r) => {
    const k = key(r)
    map.set(k, [...(map.get(k) ?? []), r])
    return map
  }, new Map<string, T[]>()),
]
const summaryMetrics = [
  ['allocated', 'Allocated (Approved)', 'Finance Approved'],
  ['committed', 'Committed POs', 'Purchase orders created'],
  ['inFlight', 'In-Flight', 'Open requests reserved'],
  ['available', 'Available', 'Net of committed and reserved'],
] as const

function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div className={`${panel} grid justify-items-center gap-2 px-5 py-10 text-center`}>
      <div className="grid size-11 place-items-center rounded-lg bg-blue-50 text-biz">
        <Icon name="file" />
      </div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="text-slate-600">{detail}</p>
    </div>
  )
}

function SubTabBar({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: string; label: string; count?: number }[]
  active: string
  onChange: (id: string) => void
}) {
  return (
    <div className="mb-4 flex flex-wrap gap-2">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3.5 py-1.5 text-sm font-semibold transition ${
            active === t.id
              ? 'border-biz bg-[#eaf4ff] text-[#005a9e]'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <span>{t.label}</span>
          {t.count !== undefined && <Badge tone={active === t.id ? 'blue' : 'neutral'}>{t.count}</Badge>}
        </button>
      ))}
    </div>
  )
}

function monthly(amount: number) {
  const cents = Math.round(amount * 100)
  const base = Math.floor(cents / 12)
  return months.map((_, i) => (base + Number(i < cents % 12)) / 100)
}

type BudgetDraftRow = {
  id: string
  dc: DC
  summary: '' | CostTypeSummary
  dcClass: string
  cost: string
  account: string
  taxonomy: string
  prior: number | null
  predictedFY27: number | null
  growthPct: number | null
  requested: string
}

function AddBudgetForm({
  dcOptions,
  fixedDC,
  existingLines,
  busy,
  command,
  onClose,
  showCancel = true,
}: {
  dcOptions: DC[]
  fixedDC?: DC
  existingLines: Line[]
  busy: boolean
  command: Command
  onClose: () => void
  showCancel?: boolean
}) {
  const defaultDC = fixedDC ?? dcOptions[0] ?? 'BLR01'
  const makeRow = (idx: number, dcVal: DC = defaultDC): BudgetDraftRow => ({
    id: `brow-${Date.now()}-${idx}`,
    dc: dcVal,
    summary: '',
    dcClass: sites[dcVal].dcClass,
    cost: '',
    account: '',
    taxonomy: '',
    prior: null,
    predictedFY27: null,
    growthPct: null,
    requested: '',
  })

  const [rows, setRows] = useState<BudgetDraftRow[]>(() => [makeRow(1)])

  function resolveAutoFields(dcVal: DC, summary: CostTypeSummary) {
    const prof = costSummaryProfiles[summary]
    const existing = existingLines.find((l) => l.dc === dcVal && l.summary === summary)
    const fy26 = existing ? existing.prior : prof.baseFY26
    const predicted = round(fy26 * (1 + prof.growthPct / 100))
    return {
      dcClass: sites[dcVal].dcClass,
      cost: existing?.cost ?? prof.cost,
      account: existing?.account ?? prof.account,
      taxonomy: existing?.taxonomy ?? prof.taxonomy,
      prior: fy26,
      predictedFY27: predicted,
      growthPct: prof.growthPct,
    }
  }

  function handleDCChange(rowId: string, newDC: DC) {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r
        if (!r.summary) return { ...r, dc: newDC, dcClass: sites[newDC].dcClass }
        return { ...r, dc: newDC, ...resolveAutoFields(newDC, r.summary) }
      }),
    )
  }

  function handleSummaryChange(rowId: string, val: string) {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r
        if (!val) {
          return {
            ...r,
            summary: '',
            dcClass: sites[r.dc].dcClass,
            cost: '',
            account: '',
            taxonomy: '',
            prior: null,
            predictedFY27: null,
            growthPct: null,
            requested: '',
          }
        }
        const sum = val as CostTypeSummary
        return {
          ...r,
          summary: sum,
          ...resolveAutoFields(r.dc, sum),
          requested: '',
        }
      }),
    )
  }

  function updateRequested(rowId: string, val: string) {
    setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, requested: val } : r)))
  }

  const invalid =
    rows.length === 0 ||
    rows.some((r) => {
      if (!r.summary || r.prior === null) return true
      const req = Number(r.requested)
      return r.requested.trim() === '' || !Number.isFinite(req) || req <= 0 || req > 1e9
    })

  const totalFY26 = round(rows.reduce((sum, r) => sum + (r.prior ?? 0), 0))
  const totalFY27 = round(
    rows.reduce((sum, r) => {
      const v = Number(r.requested)
      return sum + (Number.isFinite(v) && v > 0 ? v : 0)
    }, 0),
  )

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (invalid || busy) return
    const payloadRows = rows.map((r) => ({
      dc: r.dc,
      summary: r.summary,
      cost: r.cost,
      account: r.account,
      taxonomy: r.taxonomy,
      prior: r.prior ?? 0,
      requested: round(Number(r.requested)),
    }))
    const ok = await command(
      'add_budget',
      { rows: payloadRows },
      `Submitted ${payloadRows.length} FY27 budget line${payloadRows.length > 1 ? 's' : ''} (${usd(totalFY27)}) for Finance Review.`,
    )
    if (ok) onClose()
  }

  return (
    <form onSubmit={handleSubmit} className={`${panel} mb-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4">
        <div>
          <h2 className="text-lg font-semibold">Add FY27 Budget Lines</h2>
          <p className="mt-0.5 text-slate-600">
            Country, DC, and Class auto-fill. Select a Cost Type Summary to auto-fill FY26 budget and see a predictive FY27 figure.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showCancel && (
            <button type="button" className={button} onClick={onClose}>
              Cancel
            </button>
          )}
          <button
            type="button"
            className={button}
            onClick={() => setRows((prev) => [...prev, makeRow(prev.length + 1)])}
          >
            + Add Row
          </button>
        </div>
      </div>

      <DataTable
        headers={[
          'Country',
          'DC Name & Code',
          'DC Class',
          'Cost Type Summary (7)',
          'FY26 Budget (USD)',
          'FY27 Budget (USD)',
          'Action',
        ]}
      >
        {rows.map((row) => (
          <tr key={row.id}>
            <td className="whitespace-nowrap font-medium text-slate-700">{sites[row.dc].country}</td>
            <td className="whitespace-nowrap">
              {fixedDC ? (
                <div>
                  <span className="font-semibold text-ink">
                    {sites[row.dc].city} ({row.dc})
                  </span>
                  <span className="block text-xs text-slate-500">{sites[row.dc].center}</span>
                </div>
              ) : (
                <select
                  aria-label="Data center"
                  className={`${input} min-w-[160px]`}
                  value={row.dc}
                  onChange={(e) => handleDCChange(row.id, e.target.value as DC)}
                >
                  {dcOptions.map((d) => (
                    <option key={d} value={d}>
                      {sites[d].city} ({d}) · {sites[d].center}
                    </option>
                  ))}
                </select>
              )}
            </td>
            <td className="whitespace-nowrap">
              <Badge tone="blue">{sites[row.dc].dcClass}</Badge>
            </td>
            <td className="min-w-[230px]">
              <select
                required
                aria-label="Cost Type Summary"
                className={input}
                value={row.summary}
                onChange={(e) => handleSummaryChange(row.id, e.target.value)}
              >
                <option value="">Select Cost Type Summary</option>
                {costTypeSummaries.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </td>
            <td className="whitespace-nowrap tabular-nums">
              {row.prior !== null ? (
                <strong className="text-ink">{usd(row.prior)}</strong>
              ) : (
                <span className="text-xs text-slate-400">Auto-filled</span>
              )}
            </td>
            <td className="min-w-[210px]">
              <input
                required
                type="number"
                min="1"
                step="0.01"
                disabled={!row.summary}
                aria-label="FY27 Budget USD"
                placeholder={row.predictedFY27 ? `Predicted: ${row.predictedFY27}` : 'Select summary first'}
                className={input}
                value={row.requested}
                onChange={(e) => updateRequested(row.id, e.target.value)}
              />
              {row.predictedFY27 !== null && (
                <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600 tabular-nums">
                    Predicted: <strong>{usd(row.predictedFY27)}</strong> (+{row.growthPct}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => updateRequested(row.id, String(row.predictedFY27))}
                    className="font-semibold text-biz hover:underline"
                  >
                    Use
                  </button>
                </div>
              )}
            </td>
            <td className="whitespace-nowrap">
              {rows.length > 1 ? (
                <button
                  type="button"
                  className={button}
                  onClick={() => setRows((prev) => prev.filter((r) => r.id !== row.id))}
                >
                  Remove
                </button>
              ) : (
                <span className="text-xs text-slate-400">—</span>
              )}
            </td>
          </tr>
        ))}
      </DataTable>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-slate-700 tabular-nums">
          <span>
            Rows: <strong>{rows.length}</strong>
          </span>
          <span>
            FY26 Total: <strong>{usd(totalFY26)}</strong>
          </span>
          <span>
            FY27 Asked Total: <strong>{usd(totalFY27)}</strong>
          </span>
        </div>
        <button type="submit" disabled={invalid || busy} className={primary}>
          Submit Budget Lines <Icon name="arrow" size={16} />
        </button>
      </div>
    </form>
  )
}

function BudgetListingTable({
  lines,
  pos,
  showSite = false,
  title,
  detail,
  headerExtra,
  renderAction,
}: {
  lines: Line[]
  pos: PO[]
  showSite?: boolean
  title?: string
  detail?: string
  headerExtra?: React.ReactNode
  renderAction?: (line: Line) => React.ReactNode
}) {
  if (!lines.length) {
    return (
      <div className="grid gap-4">
        {(title || headerExtra) && (
          <div className={`${panel} flex flex-wrap items-center justify-between gap-3 px-4 py-4`}>
            <div>
              {title && <h2 className="text-lg font-semibold">{title}</h2>}
              {detail && <p className="mt-1 text-slate-600">{detail}</p>}
            </div>
            <div>{headerExtra}</div>
          </div>
        )}
        <Empty title="No budget lines found" detail="Add a budget line or adjust your filter to view budget allocations." />
      </div>
    )
  }
  const headers = [
    ...(showSite ? ['Site'] : []),
    'Cost Type Summary (7) / Account',
    'Past Year (FY26)',
    'Asked (FY27)',
    'Allocated (Approved)',
    'Committed / Available',
    'Status',
    ...(renderAction ? ['Action'] : []),
  ]
  return (
    <div className={panel}>
      {(title || headerExtra) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4">
          <div>
            {title && <h2 className="text-lg font-semibold">{title}</h2>}
            {detail && <p className="mt-1 text-slate-600">{detail}</p>}
          </div>
          <div>{headerExtra}</div>
        </div>
      )}
      <DataTable headers={headers}>
        {lines.map((l) => {
          const m = metrics([l], pos)
          const variance = l.allocated - l.requested
          return (
            <tr key={l.code}>
              {showSite && (
                <td className="whitespace-nowrap">
                  <strong>{l.dc}</strong>
                  <span className="block text-xs text-slate-600">
                    {sites[l.dc].country} · {sites[l.dc].dcClass}
                  </span>
                </td>
              )}
              <td>
                <div className="font-semibold text-ink">{l.summary}</div>
                <div className="text-slate-700">{l.cost}</div>
                <div className="text-xs text-slate-500">
                  {l.code} · {l.account} · {l.taxonomy}
                </div>
              </td>
              <td className="whitespace-nowrap tabular-nums">{usd(l.prior)}</td>
              <td className="whitespace-nowrap tabular-nums">
                <strong className="font-semibold">{usd(l.requested)}</strong>
                {l.countryOverride !== undefined && (
                  <span className="block text-xs font-medium text-[#005a9e]">
                    Country Final: {usd(l.countryOverride)}
                  </span>
                )}
              </td>
              <td className="whitespace-nowrap tabular-nums">
                {l.status === 'finance_approved' ? (
                  <>
                    <strong className="text-emerald-800">{usd(l.allocated)}</strong>
                    <span className="block text-xs text-slate-600">
                      {variance === 0 ? 'Full asked' : `${variance > 0 ? '+' : ''}${usd(variance)} vs asked`}
                    </span>
                  </>
                ) : (
                  <span className="text-slate-500">Pending ({usd(l.allocated)})</span>
                )}
              </td>
              <td className="whitespace-nowrap tabular-nums">
                <span>Committed: {usd(m.committed)}</span>
                <span className={`block text-xs ${m.available < 0 ? 'text-red-800' : 'text-slate-600'}`}>
                  Available: {usd(m.available)}
                </span>
              </td>
              <td className="whitespace-nowrap">
                <Badge tone={budgetTone(l.status)}>{budgetStatusName[l.status]}</Badge>
              </td>
              {renderAction && <td className="whitespace-nowrap">{renderAction(l)}</td>}
            </tr>
          )
        })}
      </DataTable>
    </div>
  )
}

function BudgetTree({ lines, pos, detailed }: { lines: Line[]; pos: PO[]; detailed: boolean }) {
  const levels = [
    { name: 'Cost Type Summary', label: (l: Line) => l.summary },
    { name: 'Cost Type', label: (l: Line) => l.cost },
    { name: 'Account Code', label: (l: Line) => l.account },
    { name: 'DC / Profit Center', label: (l: Line) => `${l.dc} · ${sites[l.dc].center}` },
  ].slice(0, detailed ? 4 : 3)
  function branch(rows: Line[], i: number) {
    return groups(rows, levels[i].label).map(([key, subset]) => {
      const m = metrics(subset, pos)
      const last = i === levels.length - 1
      return (
        <details className="group/node border-t border-slate-200 first:border-t-0" key={key}>
          <summary className="flex min-h-11 list-none flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 hover:bg-blue-50 sm:px-4 [&::-webkit-details-marker]:hidden">
            <span className="group-open/node:rotate-90">
              <Icon name="chevron" size={14} />
            </span>
            <Badge>{`L${i + 1}`}</Badge>
            <span className="font-semibold">{key}</span>
            <span className="ml-auto text-slate-700 tabular-nums">
              {usd(m.requested)} asked · <strong className="text-emerald-800">{usd(m.allocated)}</strong> allocated
            </span>
          </summary>
          <div className={`${last ? '' : 'ml-2 sm:ml-5'} border-t border-slate-200`}>
            {last ? (
              <div className="space-y-3 bg-slate-50 p-3 sm:p-4">
                <p className="flex flex-wrap gap-x-5 gap-y-1 text-slate-700">
                  <span>
                    FY26 Prior: <strong className="tabular-nums">{usd(m.prior)}</strong>
                  </span>
                  <span>
                    FY27 Asked: <strong className="tabular-nums">{usd(m.requested)}</strong>
                  </span>
                  {summaryMetrics.map(([k, label]) => (
                    <span key={k}>
                      {label}: <strong className="tabular-nums">{usd(m[k])}</strong>
                    </span>
                  ))}
                </p>
                {detailed && (
                  <>
                    <p className="font-semibold">
                      Monthly approved plan <span className="font-normal text-slate-600">· USD, evenly phased for this simulation</span>
                    </p>
                    <DataTable headers={months}>
                      <tr>
                        {monthly(m.allocated).map((v, j) => (
                          <td className="whitespace-nowrap" key={j}>
                            {usd(v)}
                          </td>
                        ))}
                      </tr>
                    </DataTable>
                  </>
                )}
                <p className="font-semibold">Mapped POs and requests</p>
                <p className="text-slate-700">
                  {pos
                    .filter((p) => subset.some((l) => l.code === p.code))
                    .map((p) => `${p.poNumber ?? p.id} · ${usd(p.amount)} (${statusName[p.status]})`)
                    .join('  /  ') || 'No mapped requests on this line.'}
                </p>
              </div>
            ) : (
              branch(subset, i + 1)
            )}
          </div>
        </details>
      )
    })
  }
  if (!lines.length) return null
  return (
    <div className={panel}>
      <div className="border-b border-slate-200 px-4 py-4">
        <h2 className="text-lg font-semibold">Budget hierarchy &amp; monthly phasing</h2>
        <p className="mt-1 text-slate-600">{levels.map((l) => l.name).join(' → ')}</p>
      </div>
      {branch(lines, 0)}
    </div>
  )
}

function PODetailModal({
  po,
  line,
  close,
}: {
  po: PO
  line?: Line
  close: () => void
}) {
  const stages: { key: POStatus; label: string }[] = [
    { key: 'exception', label: 'Buy Desk Exceptions' },
    { key: 'finance', label: 'Finance Review' },
    { key: 'ready', label: 'Ready for PO' },
    { key: 'committed', label: 'PO Committed' },
  ]
  const activeStageIndex =
    po.status === 'held'
      ? 1
      : stages.findIndex((s) => s.key === po.status)

  return (
    <Modal title={`PO Request Details · ${po.id}`} onClose={close}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">Current Status</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <Badge tone={stateTone(po.status)}>{statusName[po.status]}</Badge>
              {po.poNumber && (
                <Badge tone="green">
                  {po.poNumber}
                  {po.system ? ` · ${po.system}` : ''}
                </Badge>
              )}
            </div>
          </div>
          <div className="text-right tabular-nums">
            <p className="text-xs text-slate-500">Total Amount (USD)</p>
            <p className="text-xl font-semibold text-ink">{usd(po.amount)}</p>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 p-3.5">
          <p className="mb-2.5 text-xs font-semibold text-slate-600 uppercase">Workflow Progress</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {stages.map((st, idx) => {
              const reached = idx <= activeStageIndex
              const isHeld = po.status === 'held' && st.key === 'finance'
              return (
                <div
                  key={st.key}
                  className={`rounded-md border px-2.5 py-2 text-xs ${
                    isHeld
                      ? 'border-amber-300 bg-amber-50 font-semibold text-amber-900'
                      : reached
                        ? 'border-blue-200 bg-blue-50 font-semibold text-[#005a9e]'
                        : 'border-slate-200 bg-slate-50 text-slate-500'
                  }`}
                >
                  <span className="block text-[11px] opacity-75">Step {idx + 1}</span>
                  {isHeld ? 'On Hold (Finance)' : st.label}
                </div>
              )
            })}
          </div>
        </div>

        <div className="grid gap-3 rounded-lg border border-slate-200 p-4 sm:grid-cols-2">
          <div>
            <p className="text-xs text-slate-500">Supplier</p>
            <p className="font-semibold text-ink">{po.supplier}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Region / Data Center</p>
            <p className="font-semibold text-ink">
              {po.region ?? 'APAC'} · {po.dc} ({sites[po.dc].city})
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Fiscal Year / Month of Delivery</p>
            <p className="font-medium text-ink">
              {po.fiscalYear ?? 'FY27'} · {po.deliveryMonth ?? '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Work Start / Completion Date</p>
            <p className="font-medium text-ink">
              {po.start} to {po.end}
            </p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-xs text-slate-500">Description</p>
            <p className="font-medium text-ink">{po.description}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Quote Amount / Validity</p>
            <p className="font-medium text-ink tabular-nums">
              {po.quoteAmount ? `${po.currency} ${po.quoteAmount.toLocaleString()}` : `${po.currency} ${po.amount.toLocaleString()}`}
              {po.quoteValidity ? ` · Valid until ${po.quoteValidity}` : ''}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Budget Line</p>
            <p className="font-medium text-ink">{line ? `${line.summary} (${line.code})` : po.code}</p>
            {line && <p className="text-xs text-slate-500">{line.cost} · {line.account}</p>}
          </div>
          <div>
            <p className="text-xs text-slate-500">Requester → Approver</p>
            <p className="font-medium text-ink">
              {po.requester} → {po.approver}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Submitted Date / Quote File</p>
            <p className="font-medium text-ink">
              {date(po.date)} {po.quote ? `· ${po.quote}` : ''}
            </p>
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold text-slate-600 uppercase">Line Items &amp; Pricing Checks</p>
          {po.items?.length ? (
            <div className="space-y-2">
              {po.items.map((item, idx) => (
                <div key={item.id || idx} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-ink">
                        #{idx + 1} · {item.name} <span className="font-mono text-slate-600">({item.sku})</span>
                      </p>
                      <p className="mt-0.5 text-slate-700">
                        Mapping: <strong>{item.summary}</strong> · {item.cost} · {item.account}
                      </p>
                      {item.aiRecommendedSummary && (
                        <p className="text-slate-600">AI Recommendation: {item.aiRecommendedSummary}</p>
                      )}
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-semibold text-ink">{usd(item.totalUSD)}</p>
                      <p className="text-slate-600">
                        {item.qty} × {usd(item.unitUSD)} USD
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge
                      tone={
                        item.supplierCardStatus === 'pass'
                          ? 'green'
                          : 'amber'
                      }
                    >
                      Supplier Card:{' '}
                      {item.supplierCardStatus === 'pass'
                        ? `Pass (${item.supplierCardDeltaPct ?? 0}% vs ${usd(item.supplierCardRefUSD ?? 0)})`
                        : item.supplierCardStatus === 'flagged'
                          ? `Flagged (>110% of ${usd(item.supplierCardRefUSD ?? 0)})`
                          : 'No Rate Card'}
                    </Badge>
                    <Badge tone={item.pastPOStatus === 'pass' ? 'green' : item.pastPOStatus === 'blocked' ? 'red' : 'amber'}>
                      Past PO:{' '}
                      {item.pastPOStatus === 'pass'
                        ? `Pass (${item.pastPODeltaPct ?? 0}% vs ${item.pastPORefId})`
                        : item.pastPOStatus === 'blocked'
                          ? 'Blocked (No Match)'
                          : `Flagged (>110% of ${item.pastPORefId})`}
                    </Badge>
                  </div>
                  {item.comment && <p className="mt-1.5 text-slate-700">Comment: {item.comment}</p>}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-slate-600">
              {po.sku} — {po.description} ({po.qty} × {po.currency} {po.unit})
            </p>
          )}
        </div>

        {po.comments && (
          <div>
            <p className="mb-1 text-xs font-semibold text-slate-600 uppercase">Requester Comments</p>
            <p className="rounded-lg bg-slate-50 p-3 text-slate-700">{po.comments}</p>
          </div>
        )}

        <div>
          <p className="mb-2 text-xs font-semibold text-slate-600 uppercase">Policy Checks</p>
          <div className="flex flex-wrap gap-2">
            {po.flags.length ? (
              po.flags.map((f) => (
                <Badge key={f} tone="amber">
                  {f}
                </Badge>
              ))
            ) : (
              <Badge tone="green">All policy checks clear</Badge>
            )}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold text-slate-600 uppercase">Review &amp; Audit Notes</p>
          {po.notes.length > 0 ? (
            <ul className="list-disc space-y-1 rounded-lg bg-slate-50 py-3 pr-4 pl-8 text-slate-700">
              {po.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          ) : (
            <p className="text-slate-600">No review notes recorded yet.</p>
          )}
        </div>
      </div>
    </Modal>
  )
}

function Requester({
  workspace,
  profile,
  busy,
  command,
  tab,
}: SubProps & { tab: string; onNavigate: (tab: string) => void }) {
  const dc = profile.scope as DC
  const [poMode, setPoMode] = useState<'queue' | 'raise'>('queue')
  const [detailId, setDetailId] = useState('')
  const [showAddBudget, setShowAddBudget] = useState(false)

  const detailPO = workspace.pos.find((p) => p.id === detailId)
  const detailLine = detailPO ? workspace.lines.find((l) => l.code === detailPO.code) : undefined

  if (tab === 'po') {
    if (poMode === 'raise') {
      return (
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <button type="button" className={button} onClick={() => setPoMode('queue')}>
              ← Back to PO Listing
            </button>
          </div>
          <RaiseForm workspace={workspace} dc={dc} busy={busy} command={command} done={() => setPoMode('queue')} />
        </div>
      )
    }

    return (
      <>
        <Queue
          entries={workspace.pos}
          title="PO Requests"
          detail="Click any PO request to view full details, workflow progress, and review notes."
          headerExtra={
            <button type="button" className={primary} onClick={() => setPoMode('raise')}>
              + Add PO Request
            </button>
          }
          onSelect={(p) => setDetailId(p.id)}
        />
        {detailPO && <PODetailModal po={detailPO} line={detailLine} close={() => setDetailId('')} />}
      </>
    )
  }

  if (showAddBudget) {
    return (
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <button type="button" className={button} onClick={() => setShowAddBudget(false)}>
            ← Back to Budget
          </button>
        </div>
        <AddBudgetForm
          dcOptions={[dc]}
          fixedDC={dc}
          existingLines={workspace.lines}
          busy={busy}
          command={command}
          onClose={() => setShowAddBudget(false)}
          showCancel={false}
        />
      </div>
    )
  }

  return (
    <BudgetListingTable
      lines={workspace.lines}
      pos={workspace.pos}
      title="Current Budget"
      detail="View FY26 baseline, FY27 asked, allocated amounts, and approval status."
      headerExtra={
        <button type="button" className={primary} onClick={() => setShowAddBudget(true)}>
          + Add FY27 Budget Line
        </button>
      }
    />
  )
}

function RaiseForm({
  workspace,
  dc,
  busy,
  command,
  done,
}: {
  workspace: Workspace
  dc: DC
  busy: boolean
  command: Command
  done: () => void
}) {
  const newBlankItem = (idx: number): POLineItemDraft => ({
    id: `item-${Date.now()}-${idx}`,
    name: '',
    sku: '',
    qty: '1',
    unit: '',
    budgetCode: workspace.lines[0]?.code ?? '',
    comment: '',
  })

  const [supplier, setSupplier] = useState('')
  const [currency, setCurrency] = useState<Currency>('USD')
  const [fiscalYear, setFiscalYear] = useState('FY27')
  const [deliveryMonth, setDeliveryMonth] = useState(months[new Date().getMonth()] ?? 'Jan')
  const [description, setDescription] = useState('')
  const [quoteAmount, setQuoteAmount] = useState('')
  const [quoteValidity, setQuoteValidity] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [quote, setQuote] = useState('')
  const [requester, setRequester] = useState('')
  const [approver, setApprover] = useState('')
  const [comments, setComments] = useState('')
  const [items, setItems] = useState<POLineItemDraft[]>(() => [newBlankItem(1)])
  const [drag, setDrag] = useState(false)
  const [extractNotice, setExtractNotice] = useState('')

  function updateItem(id: string, patch: Partial<POLineItemDraft>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)))
  }

  function applyExtractedQuote(
    fileName: string,
    parsedSupplier: string,
    parsedDesc: string,
    parsedItems: { name: string; sku: string; qty: number; unit: number; comment: string }[],
    parsedNote?: string,
  ) {
    const relativeDate = (days: number) => {
      const d = new Date()
      d.setDate(d.getDate() + days)
      return d.toISOString().slice(0, 10)
    }
    const startDate = relativeDate(14)
    const endDate = relativeDate(28)
    const mappedItems: POLineItemDraft[] = parsedItems.map((it, idx) => {
      const recLine =
        workspace.lines.find(
          (l) =>
            l.summary ===
            (pastPOCatalog.find((b) => b.sku.toLowerCase() === it.sku.toLowerCase())?.summary ?? ''),
        ) ??
        workspace.lines.find((l) =>
          pastPOCatalog.some(
            (b) => b.summary === l.summary && b.keywords.some((kw) => `${it.name} ${it.sku}`.toLowerCase().includes(kw)),
          ),
        ) ??
        workspace.lines[0]
      return {
        id: `item-q-${Date.now()}-${idx}`,
        name: it.name,
        sku: it.sku,
        qty: String(it.qty),
        unit: String(it.unit),
        budgetCode: recLine?.code ?? '',
        comment: it.comment,
      }
    })
    const totalQuote = round(parsedItems.reduce((sum, it) => sum + it.qty * it.unit, 0))
    setSupplier(parsedSupplier)
    setCurrency('USD')
    setFiscalYear('FY27')
    setDeliveryMonth(months[new Date(startDate).getMonth()] ?? 'Jan')
    setDescription(parsedDesc)
    setQuoteAmount(String(totalQuote))
    setQuoteValidity(relativeDate(45))
    setStart(startDate)
    setEnd(endDate)
    setRequester((prev) => prev || `${sites[dc].city} Site Requester`)
    setApprover((prev) => prev || 'Site Operations Manager')
    setComments(parsedNote ?? `Auto-extracted from ${fileName || 'uploaded quote'}.`)
    setItems(mappedItems)
    setExtractNotice(
      `Extracted ${mappedItems.length} line item${mappedItems.length > 1 ? 's' : ''} (${usd(totalQuote)}) from ${fileName || 'quote'}.`,
    )
  }

  function extractFromFilename(fileName: string) {
    const lower = fileName.toLowerCase()
    if (/dnp|flag|exception|restricted/.test(lower)) {
      applyExtractedQuote(
        fileName,
        'Restricted DNP Trading',
        'Emergency PDU replacement for critical power rack',
        [
          {
            name: 'Rack power distribution units',
            sku: 'UPS-PDU-24',
            qty: 2,
            unit: 2200,
            comment: 'Above 110% threshold due to rush freight',
          },
        ],
        'Urgent exception vendor quote extracted.',
      )
      return
    }
    if (/optic|fiber|network|northwind/.test(lower)) {
      applyExtractedQuote(
        fileName,
        'Northwind Optics',
        'Core fiber optic & high-density rack expansion',
        [
          {
            name: '400G optical transceivers',
            sku: 'OPT-400G-LR',
            qty: 4,
            unit: 9400,
            comment: 'Within Northwind contracted rate card',
          },
          {
            name: '42U high-density server rack & cabling',
            sku: 'RACK-42U-PRO',
            qty: 3,
            unit: 2400,
            comment: 'Standard network rack bundle',
          },
        ],
      )
      return
    }
    if (/cool|chiller|crac|hvac|fabrikam/.test(lower)) {
      applyExtractedQuote(
        fileName,
        'Fabrikam Thermal Corp',
        'Chiller cooling coil & preventive MEP service',
        [
          {
            name: 'Precision CRAC cooling coil kit',
            sku: 'CHIL-CRAC-08',
            qty: 2,
            unit: 6200,
            comment: 'Contracted Fabrikam thermal pricing',
          },
          {
            name: 'Preventive MEP & HVAC annual service',
            sku: 'MEP-HVAC-PM',
            qty: 1,
            unit: 3000,
            comment: 'Annual preventive service coverage',
          },
        ],
      )
      return
    }
    if (/sec|cam|biometric|adatum/.test(lower)) {
      applyExtractedQuote(
        fileName,
        'Adatum Security',
        'Site perimeter camera & biometric access upgrade',
        [
          {
            name: 'Perimeter IP camera & biometric reader kit',
            sku: 'CAM-SEC-IP8',
            qty: 6,
            unit: 1200,
            comment: 'Approved Adatum security rate card',
          },
        ],
      )
      return
    }
    if (/fire|ehs|safety/.test(lower)) {
      applyExtractedQuote(
        fileName,
        'Fabrikam Thermal Corp',
        'FM-200 fire suppression & EHS inspection',
        [
          {
            name: 'FM-200 fire suppression & EHS inspection kit',
            sku: 'FIRE-FM200-KIT',
            qty: 2,
            unit: 3750,
            comment: 'Annual EHS safety compliance',
          },
        ],
      )
      return
    }
    applyExtractedQuote(
      fileName,
      'Contoso Power Systems',
      'FY27 Critical power PDU & CRAC preventive cooling kits',
      [
        {
          name: 'Rack power distribution units',
          sku: 'UPS-PDU-24',
          qty: 8,
          unit: 1475,
          comment: 'Within contracted Contoso rate card',
        },
        {
          name: 'Precision CRAC cooling coil kit',
          sku: 'CHIL-CRAC-08',
          qty: 2,
          unit: 6100,
          comment: 'Scheduled preventive replacement',
        },
      ],
    )
  }

  async function handleQuoteFile(file?: File) {
    if (!file) return
    setQuote(file.name)
    if (/\.(csv|txt|json)$/i.test(file.name) && file.size <= 500000) {
      try {
        const raw = await file.text()
        if (/\.json$/i.test(file.name)) {
          const parsed = JSON.parse(raw) as {
            supplier?: string
            description?: string
            items?: { name?: string; sku?: string; qty?: number; unit?: number; comment?: string }[]
          }
          const validParsed = (parsed.items ?? []).filter(
            (it) => it.name && it.sku && Number(it.qty) > 0 && Number(it.unit) > 0,
          )
          if (validParsed.length) {
            applyExtractedQuote(
              file.name,
              parsed.supplier || 'Contoso Power Systems',
              parsed.description || `Quote extracted from ${file.name}`,
              validParsed.map((it) => ({
                name: String(it.name),
                sku: String(it.sku),
                qty: Math.max(1, Math.round(Number(it.qty))),
                unit: Number(it.unit),
                comment: it.comment ? String(it.comment) : 'Extracted from JSON quote',
              })),
            )
            return
          }
        } else {
          const lines = raw
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
          const parsedRows: { name: string; sku: string; qty: number; unit: number; comment: string }[] = []
          for (const line of lines) {
            const parts = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''))
            if (parts.length >= 4 && !/^(sku|item|name)/i.test(parts[0])) {
              const maybeQty = Number(parts[2])
              const maybeUnit = Number(parts[3])
              if (parts[0] && parts[1] && Number.isFinite(maybeQty) && maybeQty > 0 && Number.isFinite(maybeUnit) && maybeUnit > 0) {
                parsedRows.push({
                  sku: parts[0],
                  name: parts[1],
                  qty: Math.round(maybeQty),
                  unit: maybeUnit,
                  comment: parts[4] || 'Extracted from CSV quote',
                })
              }
            }
          }
          if (parsedRows.length) {
            const matchedSup =
              approvedSuppliers.find((s) => raw.toLowerCase().includes(s.toLowerCase())) ?? 'Contoso Power Systems'
            applyExtractedQuote(file.name, matchedSup, `Quote extracted from ${file.name}`, parsedRows)
            return
          }
        }
      } catch {
        // Fall back to filename-based quote extraction below.
      }
    }
    extractFromFilename(file.name)
  }

  function extract() {
    extractFromFilename(quote || 'contoso-quote.pdf')
  }

  const evaluated = items.map((item) => ({
    item,
    eval: evaluateLineItem(item, supplier, currency, workspace.lines, workspace.pos),
    mappedLine: workspace.lines.find((l) => l.code === item.budgetCode),
  }))

  const totalPOUSD = round(evaluated.reduce((sum, entry) => sum + entry.eval.totalUSD, 0))
  const totalPOCurrency = round(evaluated.reduce((sum, entry) => sum + entry.eval.totalCurrency, 0))
  const blockedItems = evaluated.filter((e) => e.eval.pastPOStatus === 'blocked')
  const flaggedItems = evaluated.filter((e) => e.eval.flags.length > 0)
  const isDnpSupplier = /dnp|restricted|hold\b/i.test(supplier)

  const quoteAmountNum = Number(quoteAmount)
  let validationError = ''
  if (!supplier.trim() || !requester.trim() || !approver.trim() || !description.trim()) {
    validationError = 'Complete Supplier, Description, Requester, and Approver details.'
  } else if (!Number.isFinite(quoteAmountNum) || quoteAmountNum <= 0) {
    validationError = 'Enter a valid positive Quote Amount.'
  } else if (!validDate(quoteValidity)) {
    validationError = 'Enter a valid Quote Validity date.'
  } else if (!validDate(start) || !validDate(end) || end < start) {
    validationError = 'Enter a valid Work start date and Work completion date.'
  } else if (!items.length) {
    validationError = 'Add at least one line item.'
  } else {
    for (let i = 0; i < evaluated.length; i++) {
      const { item, eval: ev } = evaluated[i]
      if (!item.name.trim() || !item.sku.trim() || !item.budgetCode) {
        validationError = `Line item #${i + 1}: complete Item Name, SKU, and Finance Budget Mapping.`
        break
      }
      const q = Number(item.qty)
      const u = Number(item.unit)
      if (!Number.isInteger(q) || q < 1 || !Number.isFinite(u) || u <= 0) {
        validationError = `Line item #${i + 1}: enter a whole quantity and positive unit price.`
        break
      }
      if (ev.pastPOStatus === 'blocked') {
        validationError = `Line item #${i + 1} ("${item.name}") is Blocked: no matching Past PO data found.`
        break
      }
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (validationError || busy) return
    const ok = await command(
      'raise',
      {
        supplier: supplier.trim(),
        currency,
        fiscalYear,
        deliveryMonth,
        description: description.trim(),
        quoteAmount: quoteAmountNum,
        quoteValidity,
        start,
        end,
        quote,
        requester: requester.trim(),
        approver: approver.trim(),
        comments: comments.trim(),
        items,
      },
      'PO request submitted. You can follow its progress in the PO Requests listing.',
    )
    if (ok) done()
  }

  if (!workspace.lines.length)
    return <Empty title="No budget line available" detail="A site budget line is required before a PO request can be raised." />

  return (
    <form onSubmit={submit} className="grid gap-4">
      <datalist id="approved-suppliers">
        {approvedSuppliers.map((sup) => (
          <option key={sup} value={sup} />
        ))}
      </datalist>

      <section className={`${panel} p-4 sm:p-5`}>
        <h2 className="text-lg font-semibold">Supplier quote</h2>
        <p className="mt-1 text-slate-600">
          Upload a supplier quote (CSV, JSON, TXT, or PDF) to automatically extract supplier details, quote amount, and line items.
        </p>
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            void handleQuoteFile(e.dataTransfer.files[0])
          }}
          className={`mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-4 ${
            drag ? 'border-biz bg-blue-50' : 'border-slate-400 bg-slate-50'
          }`}
        >
          <Icon name="upload" />
          <label className="min-w-0 flex-1 font-medium">
            <span className="block break-all">{quote || 'Drag and drop a quote here, or choose a file'}</span>
            <input
              className="mt-2 max-w-full text-sm file:mr-3 file:min-h-11 file:rounded file:border file:border-slate-300 file:bg-white file:px-3 file:font-semibold"
              type="file"
              onChange={(e) => void handleQuoteFile(e.target.files?.[0])}
            />
          </label>
          <button className={button} type="button" onClick={extract}>
            <Icon name="bolt" size={16} />
            Re-extract Quote
          </button>
        </div>
        {extractNotice && (
          <p role="status" className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
            {extractNotice}
          </p>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={`${panel} p-4 sm:p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold">Supplier Details</h2>
              <p className="mt-0.5 text-xs text-slate-600">Supplier pricing is checked against rate cards (≤110% threshold).</p>
            </div>
            {supplier.trim() && (
              <Badge tone={isDnpSupplier ? 'red' : approvedSuppliers.some((s) => s.toLowerCase() === supplier.trim().toLowerCase()) ? 'green' : 'amber'}>
                {isDnpSupplier
                  ? 'DNP / Restricted Flag'
                  : approvedSuppliers.some((s) => s.toLowerCase() === supplier.trim().toLowerCase())
                    ? 'Contracted Rate Card'
                    : 'Uncontracted Supplier'}
              </Badge>
            )}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 font-medium sm:col-span-2">
              <span>
                Supplier Name <span className="text-red-800">*</span>
              </span>
              <input
                required
                list="approved-suppliers"
                placeholder="Choose or type supplier name"
                className={input}
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                maxLength={200}
              />
            </label>
            <label className="grid gap-1 font-medium">
              <span>
                Currency <span className="text-red-800">*</span>
              </span>
              <select className={input} value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
                {Object.keys(rates).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 font-medium">
              <span>
                Quote Amount ({currency}) <span className="text-red-800">*</span>
              </span>
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                placeholder="e.g. 24000"
                className={input}
                value={quoteAmount}
                onChange={(e) => setQuoteAmount(e.target.value)}
              />
            </label>
            <label className="grid gap-1 font-medium">
              <span>
                Quote Validity <span className="text-red-800">*</span>
              </span>
              <input
                required
                type="date"
                className={input}
                value={quoteValidity}
                onChange={(e) => setQuoteValidity(e.target.value)}
              />
            </label>
            <label className="grid gap-1 font-medium">
              <span>
                Month of Delivery <span className="text-red-800">*</span>
              </span>
              <select className={input} value={deliveryMonth} onChange={(e) => setDeliveryMonth(e.target.value)}>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 font-medium">
              <span>
                Work Start Date <span className="text-red-800">*</span>
              </span>
              <input required type="date" className={input} value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label className="grid gap-1 font-medium">
              <span>
                Work Completion Date <span className="text-red-800">*</span>
              </span>
              <input
                required
                type="date"
                min={start || undefined}
                className={input}
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
            <label className="grid gap-1 font-medium sm:col-span-2">
              <span>
                Description <span className="text-red-800">*</span>
              </span>
              <input
                required
                placeholder="Describe scope of work or equipment delivery"
                className={input}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={400}
              />
            </label>
          </div>
        </section>

        <section className={`${panel} p-4 sm:p-5`}>
          <h2 className="text-lg font-semibold">DC Details</h2>
          <p className="mt-0.5 text-xs text-slate-600">Site location, fiscal period, and approval routing for {dc}.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 font-medium">
              Region *<input className={`${input} bg-slate-50`} value="APAC" readOnly />
            </label>
            <label className="grid gap-1 font-medium">
              Country *<input className={`${input} bg-slate-50`} value={sites[dc].country} readOnly />
            </label>
            <label className="grid gap-1 font-medium">
              DC Name *<input className={`${input} bg-slate-50`} value={sites[dc].city} readOnly />
            </label>
            <label className="grid gap-1 font-medium">
              DC Short Code *<input className={`${input} bg-slate-50`} value={dc} readOnly />
            </label>
            <label className="grid gap-1 font-medium">
              DC Class *<input className={`${input} bg-slate-50`} value={sites[dc].dcClass} readOnly />
            </label>
            <label className="grid gap-1 font-medium">
              Fiscal Year *
              <select className={input} value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)}>
                <option value="FY26">FY26</option>
                <option value="FY27">FY27</option>
                <option value="FY28">FY28</option>
              </select>
            </label>
            <label className="grid gap-1 font-medium sm:col-span-2">
              Profit Center *<input className={`${input} bg-slate-50`} value={sites[dc].center} readOnly />
            </label>
            <label className="grid gap-1 font-medium">
              <span>
                Requester <span className="text-red-800">*</span>
              </span>
              <input
                required
                placeholder="e.g. Bengaluru Site Requester"
                className={input}
                value={requester}
                onChange={(e) => setRequester(e.target.value)}
                maxLength={160}
              />
            </label>
            <label className="grid gap-1 font-medium">
              <span>
                Approver <span className="text-red-800">*</span>
              </span>
              <input
                required
                placeholder="e.g. Site Operations Manager"
                className={input}
                value={approver}
                onChange={(e) => setApprover(e.target.value)}
                maxLength={160}
              />
            </label>
          </div>
        </section>
      </div>

      <section className={`${panel} p-4 sm:p-5`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">PO Line Items &amp; Finance Mapping</h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Line items must match Past PO data (≤110% threshold) or they are marked <strong>Blocked</strong>. Prices &gt;110% are flagged at the line-item level.
            </p>
          </div>
          <button
            type="button"
            className={button}
            onClick={() => setItems((prev) => [...prev, newBlankItem(prev.length + 1)])}
          >
            + Add Line Item
          </button>
        </div>

        <div className="space-y-4">
          {evaluated.map(({ item, eval: ev, mappedLine }, idx) => {
            const matchesAI = ev.aiRecommendedLine && ev.aiRecommendedLine.code === item.budgetCode
            return (
              <div
                key={item.id}
                className={`rounded-xl border p-4 ${
                  ev.pastPOStatus === 'blocked'
                    ? 'border-red-300 bg-red-50/30'
                    : ev.flags.length > 0
                      ? 'border-amber-300 bg-amber-50/25'
                      : 'border-slate-200 bg-slate-50/50'
                }`}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">Line Item #{idx + 1}</span>
                    {ev.pastPOStatus === 'blocked' && <Badge tone="red">Blocked · No Past PO Match</Badge>}
                    {ev.pastPOStatus === 'flagged' && (
                      <Badge tone="amber">Flagged · Past PO +{ev.pastPODeltaPct}% (&gt;110%)</Badge>
                    )}
                    {ev.supplierCardStatus === 'flagged' && (
                      <Badge tone="amber">Flagged · Supplier Card +{ev.supplierCardDeltaPct}% (&gt;110%)</Badge>
                    )}
                  </div>
                  {items.length > 1 && (
                    <button
                      type="button"
                      className="text-xs font-semibold text-slate-500 hover:text-red-700 hover:underline"
                      onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div className="grid gap-3 md:grid-cols-12">
                  <label className="grid gap-1 font-medium md:col-span-4">
                    <span className="text-xs">
                      Line Item Name <span className="text-red-800">*</span>
                    </span>
                    <input
                      required
                      placeholder="e.g. Rack power distribution units"
                      className={input}
                      value={item.name}
                      onChange={(e) => updateItem(item.id, { name: e.target.value })}
                      maxLength={200}
                    />
                  </label>

                  <label className="grid gap-1 font-medium md:col-span-2">
                    <span className="text-xs">
                      SKU <span className="text-red-800">*</span>
                    </span>
                    <input
                      required
                      placeholder="e.g. UPS-PDU-24"
                      className={input}
                      value={item.sku}
                      onChange={(e) => updateItem(item.id, { sku: e.target.value })}
                      maxLength={80}
                    />
                  </label>

                  <label className="grid gap-1 font-medium md:col-span-2">
                    <span className="text-xs">
                      Quantity <span className="text-red-800">*</span>
                    </span>
                    <input
                      required
                      type="number"
                      min="1"
                      step="1"
                      className={input}
                      value={item.qty}
                      onChange={(e) => updateItem(item.id, { qty: e.target.value })}
                    />
                  </label>

                  <label className="grid gap-1 font-medium md:col-span-2">
                    <span className="text-xs">
                      Unit Price ({currency}) <span className="text-red-800">*</span>
                    </span>
                    <input
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      className={input}
                      value={item.unit}
                      onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                    />
                  </label>

                  <div className="grid gap-1 md:col-span-2">
                    <span className="text-xs font-medium text-slate-600">Total Price</span>
                    <div className="flex min-h-11 flex-col justify-center rounded-md border border-slate-200 bg-white px-3 py-1.5 tabular-nums">
                      <strong className="text-sm text-ink">{usd(ev.totalUSD)} USD</strong>
                      {currency !== 'USD' && (
                        <span className="text-[11px] text-slate-500">
                          {currency} {ev.totalCurrency.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid gap-3 border-t border-slate-200/80 pt-3 lg:grid-cols-12">
                  <div className="space-y-2 lg:col-span-5">
                    <label className="grid gap-1 font-medium">
                      <span className="text-xs">
                        Finance Mapping (Cost Type Summary · Cost Type · Account) <span className="text-red-800">*</span>
                      </span>
                      <select
                        required
                        className={input}
                        value={item.budgetCode}
                        onChange={(e) => updateItem(item.id, { budgetCode: e.target.value })}
                      >
                        <option value="">Choose Cost Type Summary / Account</option>
                        {workspace.lines.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.summary} · {l.cost} · {l.account}
                          </option>
                        ))}
                      </select>
                    </label>

                    {mappedLine && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span>
                          Summary: <strong className="text-slate-800">{mappedLine.summary}</strong>
                        </span>
                        <span>
                          Cost Type: <strong className="text-slate-800">{mappedLine.cost}</strong>
                        </span>
                        <span>
                          Account: <strong className="text-slate-800">{mappedLine.account}</strong>
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-indigo-950">AI Finance Recommendation: </span>
                        <span className="text-indigo-900">
                          {ev.aiRecommendedSummary}
                          {ev.aiRecommendedLine ? ` (${ev.aiRecommendedLine.account})` : ''}
                        </span>
                        <span className="block text-[11px] text-indigo-700">{ev.aiReason}</span>
                      </div>
                      {ev.aiRecommendedLine && !matchesAI ? (
                        <button
                          type="button"
                          onClick={() => updateItem(item.id, { budgetCode: ev.aiRecommendedLine!.code })}
                          className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                        >
                          Apply AI
                        </button>
                      ) : (
                        <Badge tone="blue">Matches AI</Badge>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2 lg:col-span-4">
                    <div className="rounded-lg border border-slate-200 bg-white p-3">
                      <p className="text-[11px] font-semibold text-slate-500 uppercase">Supplier Card Check (≤110%)</p>
                      <div className="mt-1.5">
                        {ev.supplierCardStatus === 'pass' ? (
                          <>
                            <Badge tone="green">Pass · {ev.supplierCardDeltaPct}%</Badge>
                            <p className="mt-1 text-xs text-slate-600 tabular-nums">
                              Card: {usd(ev.supplierCardRefUSD ?? 0)} · Max 110%: {usd(round((ev.supplierCardRefUSD ?? 0) * 1.1))}
                            </p>
                          </>
                        ) : ev.supplierCardStatus === 'flagged' ? (
                          <>
                            <Badge tone="amber">Flagged · +{ev.supplierCardDeltaPct}%</Badge>
                            <p className="mt-1 text-xs text-amber-900 tabular-nums">
                              Exceeds 110% of {usd(ev.supplierCardRefUSD ?? 0)} card price
                            </p>
                          </>
                        ) : (
                          <>
                            <Badge tone="amber">No Rate Card</Badge>
                            <p className="mt-1 text-xs text-slate-600">Not on contracted rate card</p>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-white p-3">
                      <p className="text-[11px] font-semibold text-slate-500 uppercase">Past PO Pricing Check (≤110%)</p>
                      <div className="mt-1.5">
                        {ev.pastPOStatus === 'pass' ? (
                          <>
                            <Badge tone="green">Pass · {ev.pastPODeltaPct ?? 0}%</Badge>
                            <p className="mt-1 text-xs text-slate-600 tabular-nums">
                              {ev.pastPORefId}: {usd(ev.pastPORefUSD ?? 0)} · Max: {usd(round((ev.pastPORefUSD ?? 0) * 1.1))}
                            </p>
                          </>
                        ) : ev.pastPOStatus === 'flagged' ? (
                          <>
                            <Badge tone="amber">Flagged · +{ev.pastPODeltaPct}%</Badge>
                            <p className="mt-1 text-xs text-amber-900 tabular-nums">
                              Exceeds 110% of {ev.pastPORefId} ({usd(ev.pastPORefUSD ?? 0)})
                            </p>
                          </>
                        ) : (
                          <>
                            <Badge tone="red">Blocked</Badge>
                            <p className="mt-1 text-xs font-medium text-red-900">
                              No Past PO match for this item/SKU
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <label className="grid gap-1 font-medium lg:col-span-3">
                    <span className="text-xs">Line Item Comments</span>
                    <textarea
                      rows={3}
                      maxLength={400}
                      placeholder="Add pricing note or justification for this item…"
                      className={input}
                      value={item.comment}
                      onChange={(e) => updateItem(item.id, { comment: e.target.value })}
                    />
                  </label>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section className={`${panel} p-4 sm:p-5`}>
        <div className="grid gap-4">
          <label className="grid gap-1 font-medium">
            <span>Overall PO Comments / Justification</span>
            <textarea
              rows={2}
              maxLength={800}
              placeholder="Provide business justification, variance explanation, or delivery notes…"
              className={input}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
            />
          </label>

          {blockedItems.length > 0 && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
              <strong>Submission Blocked:</strong> {blockedItems.length} line item(s) have no matching Past PO data. Select a matched Past PO item/SKU before submitting.
            </div>
          )}

          {blockedItems.length === 0 && (flaggedItems.length > 0 || isDnpSupplier) && (
            <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <strong>Line-Item Exceptions Detected:</strong> This PO will be routed to <strong>Buy Desk Exceptions</strong> for review before Finance approval.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <div className="tabular-nums">
              <strong className="text-base">
                Total PO Request: {usd(totalPOUSD)} USD
                {currency !== 'USD' ? ` (${currency} ${totalPOCurrency.toLocaleString()})` : ''}
              </strong>
              <p className="text-xs text-slate-600">{items.length} line item(s)</p>
              {validationError && <p className="mt-1 text-sm text-red-800">{validationError}</p>}
            </div>
            <button type="submit" disabled={!!validationError || busy} className={primary}>
              Submit PO Request <Icon name="arrow" size={16} />
            </button>
          </div>
        </div>
      </section>
    </form>
  )
}

function CountryStartBudgeting({
  country,
  lines,
  busy,
  command,
  onDone,
}: {
  country: Country
  lines: Line[]
  busy: boolean
  command: Command
  onDone: () => void
}) {
  const dcClasses = ['Class A', 'Class B', 'Class C'] as const
  const initialOverrides: Record<string, string> = {}
  for (const cls of dcClasses) {
    for (const summary of costTypeSummaries) {
      const matching = lines.filter((l) => sites[l.dc].dcClass === cls && l.summary === summary)
      if (matching.length > 0) {
        const key = `${cls}::${summary}`
        const val = matching.reduce((sum, l) => sum + (l.countryOverride ?? l.requested), 0)
        initialOverrides[key] = String(round(val))
      }
    }
  }

  const [overrides, setOverrides] = useState<Record<string, string>>(initialOverrides)

  const classSections = dcClasses.map((cls) => {
    const classLines = lines.filter((l) => sites[l.dc].dcClass === cls)
    const rows = costTypeSummaries
      .map((summary) => {
        const matching = classLines.filter((l) => l.summary === summary)
        if (!matching.length) return null
        const key = `${cls}::${summary}`
        const fy27Cumulative = round(matching.reduce((s, l) => s + l.requested, 0))
        const fy26Sum = round(matching.reduce((s, l) => s + l.prior, 0))
        const overrideStr = overrides[key] ?? String(fy27Cumulative)
        const overrideNum = Number(overrideStr)
        return {
          key,
          summary,
          fy27Cumulative,
          fy26Sum,
          overrideStr,
          overrideNum: Number.isFinite(overrideNum) && overrideNum >= 0 ? round(overrideNum) : 0,
          valid: overrideStr.trim() !== '' && Number.isFinite(overrideNum) && overrideNum >= 0 && overrideNum <= 1e9,
        }
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)

    const totalFY27 = round(rows.reduce((s, r) => s + r.fy27Cumulative, 0))
    const totalFY26 = round(rows.reduce((s, r) => s + r.fy26Sum, 0))
    const totalOverride = round(rows.reduce((s, r) => s + r.overrideNum, 0))
    return { cls, rows, totalFY27, totalFY26, totalOverride }
  })

  const grandFY27 = round(classSections.reduce((s, c) => s + c.totalFY27, 0))
  const grandFY26 = round(classSections.reduce((s, c) => s + c.totalFY26, 0))
  const grandOverride = round(classSections.reduce((s, c) => s + c.totalOverride, 0))
  const hasInvalid = classSections.some((c) => c.rows.some((r) => !r.valid))

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (hasInvalid || busy || !lines.length) return
    const payload: Record<string, number> = {}
    for (const sec of classSections) {
      for (const r of sec.rows) {
        payload[r.key] = r.overrideNum
      }
    }
    const ok = await command(
      'country_budget',
      { overrides: payload },
      `${country} Class-wise FY27 budget (${usd(grandOverride)}) saved and submitted to Finance.`,
    )
    if (ok) onDone()
  }

  return (
    <form onSubmit={handleSubmit} className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4">
        <div>
          <h2 className="text-lg font-semibold">{country} · Class &amp; Cost Type Budgeting</h2>
          <p className="mt-0.5 text-slate-600">
            Cumulative DC requests grouped by Class (Class A, Class B, Class C) and Cost Type Summary. Adjust the final country override before submitting.
          </p>
        </div>
        <Badge tone="blue">{country} Consolidation</Badge>
      </div>

      <DataTable
        headers={[
          'Country',
          'Class',
          'Cost Type Summary',
          'FY27 DC Cumulative (USD)',
          'FY26 Baseline (USD)',
          'Variance ($)',
          'Variance (%)',
          'Country Final Override (USD)',
        ]}
      >
        {classSections.map((sec) => [
          ...sec.rows.map((r) => {
            const diff = round(r.fy27Cumulative - r.fy26Sum)
            return (
              <tr key={r.key}>
                <td className="whitespace-nowrap">{country}</td>
                <td className="whitespace-nowrap">
                  <Badge tone="blue">{sec.cls}</Badge>
                </td>
                <td className="font-medium text-ink">{r.summary}</td>
                <td className="whitespace-nowrap font-semibold tabular-nums">{usd(r.fy27Cumulative)}</td>
                <td className="whitespace-nowrap tabular-nums">{usd(r.fy26Sum)}</td>
                <td className={`whitespace-nowrap tabular-nums ${diff < 0 ? 'text-red-800' : ''}`}>{usd(diff)}</td>
                <td className="whitespace-nowrap tabular-nums">{percent(diff, r.fy26Sum)}</td>
                <td className="min-w-[190px]">
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    aria-label={`${sec.cls} ${r.summary} override`}
                    className={`${input} ${!r.valid ? 'border-red-500 bg-red-50/50' : ''}`}
                    value={r.overrideStr}
                    onChange={(e) => setOverrides((prev) => ({ ...prev, [r.key]: e.target.value }))}
                  />
                </td>
              </tr>
            )
          }),
          <tr key={`${sec.cls}-total`} className="bg-slate-100/90 font-semibold text-ink">
            <td>{country}</td>
            <td className="whitespace-nowrap">{sec.cls} Total</td>
            <td className="text-slate-600">
              {sec.rows.length ? `${sec.rows.length} Cost Type Summar${sec.rows.length === 1 ? 'y' : 'ies'}` : 'No DC requests in this class'}
            </td>
            <td className="whitespace-nowrap tabular-nums">{usd(sec.totalFY27)}</td>
            <td className="whitespace-nowrap tabular-nums">{usd(sec.totalFY26)}</td>
            <td className="whitespace-nowrap tabular-nums">{usd(sec.totalFY27 - sec.totalFY26)}</td>
            <td className="whitespace-nowrap tabular-nums">{percent(sec.totalFY27 - sec.totalFY26, sec.totalFY26)}</td>
            <td className="whitespace-nowrap text-[#005a9e] tabular-nums">{usd(sec.totalOverride)}</td>
          </tr>,
        ])}
        <tr className="bg-blue-50/80 font-bold text-ink">
          <td>{country}</td>
          <td>Grand Total</td>
          <td>All Classes (A, B, C)</td>
          <td className="whitespace-nowrap tabular-nums">{usd(grandFY27)}</td>
          <td className="whitespace-nowrap tabular-nums">{usd(grandFY26)}</td>
          <td className="whitespace-nowrap tabular-nums">{usd(grandFY27 - grandFY26)}</td>
          <td className="whitespace-nowrap tabular-nums">{percent(grandFY27 - grandFY26, grandFY26)}</td>
          <td className="whitespace-nowrap text-biz tabular-nums">{usd(grandOverride)}</td>
        </tr>
      </DataTable>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-4">
        <span className="text-slate-600 tabular-nums">
          DC Cumulative: <strong>{usd(grandFY27)}</strong> · Country Final Override: <strong>{usd(grandOverride)}</strong> (Delta:{' '}
          <strong>{usd(grandOverride - grandFY27)}</strong>)
        </span>
        <button type="submit" disabled={hasInvalid || busy || !lines.length} className={primary}>
          Save Overrides &amp; Submit to Finance <Icon name="arrow" size={16} />
        </button>
      </div>
    </form>
  )
}

function CountryWorkspace({ workspace, profile, busy, command }: SubProps) {
  const country = profile.scope as Country
  const [filter, setFilter] = useState('')
  const [budgetView, setBudgetView] = useState<'listing' | 'reconciliation'>('listing')
  const [startBudgeting, setStartBudgeting] = useState(false)

  const countryDCs = Object.entries(sites)
    .filter(([, s]) => s.country === country)
    .map(([k]) => k as DC)
  const lines = workspace.lines.filter((l) => !filter || l.dc === filter)
  const submitted = workspace.submitted[country]

  if (startBudgeting) {
    return (
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <button type="button" className={button} onClick={() => setStartBudgeting(false)}>
            ← Back to Listing
          </button>
        </div>
        <CountryStartBudgeting
          country={country}
          lines={workspace.lines}
          busy={busy}
          command={command}
          onDone={() => setStartBudgeting(false)}
        />
      </div>
    )
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SubTabBar
          tabs={[
            { id: 'listing', label: 'DC Budget Requests', count: lines.length },
            { id: 'reconciliation', label: 'Asked vs. Allocated Reconciliation' },
          ]}
          active={budgetView}
          onChange={(id) => setBudgetView(id as 'listing' | 'reconciliation')}
        />
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <select className={`${input} w-auto`} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All {country} sites</option>
            {countryDCs.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <button type="button" className={primary} disabled={!workspace.lines.length} onClick={() => setStartBudgeting(true)}>
            Start Budgeting <Icon name="arrow" size={16} />
          </button>
        </div>
      </div>

      {budgetView === 'listing' ? (
        <>
          <BudgetListingTable
            lines={lines}
            pos={workspace.pos}
            showSite
            renderAction={(line) =>
              line.status === 'finance_review' ? (
                <button
                  type="button"
                  className={button}
                  disabled={busy}
                  onClick={() =>
                    command('submit_cfo', { code: line.code }, `${line.code} submitted for CFO approval.`)
                  }
                >
                  Submit for CFO
                </button>
              ) : (
                <span className="text-xs text-slate-500">—</span>
              )
            }
          />
          {submitted && (
            <p className="text-sm text-slate-600">
              Latest country consolidation submitted to Finance on {date(submitted)}.
            </p>
          )}
        </>
      ) : (
        <div className="grid gap-4">
          {lines.length ? (
            <div className={panel}>
              <DataTable
                headers={[
                  'Site',
                  '7 Cost Type Summary',
                  'Past Year (FY26)',
                  'Asked (FY27)',
                  'Allocated (USD)',
                  'Gap / Cut',
                  'Status',
                ]}
              >
                {groups(lines, (l) => l.dc).map(([dc, group]) => {
                  const p = group.reduce((acc, l) => acc + l.prior, 0)
                  const req = group.reduce((acc, l) => acc + l.requested, 0)
                  const alloc = group.reduce((acc, l) => acc + l.allocated, 0)
                  return [
                    <tr key={`${dc}-total`} className="bg-blue-50/70 font-semibold">
                      <td>{dc} subtotal</td>
                      <td>All categories</td>
                      <td>{usd(p)}</td>
                      <td>{usd(req)}</td>
                      <td>{usd(alloc)}</td>
                      <td>
                        {usd(alloc - req)} ({percent(alloc - req, req)})
                      </td>
                      <td>
                        <Badge tone={workspace.locked ? 'green' : 'blue'}>
                          {workspace.locked ? 'Baseline Locked' : 'Site Subtotal'}
                        </Badge>
                      </td>
                    </tr>,
                    ...group.map((l) => (
                      <tr key={l.code}>
                        <td className="whitespace-nowrap">
                          {l.dc} · {sites[l.dc].center}
                        </td>
                        <td>
                          <strong>{l.summary}</strong>
                          <span className="block text-xs text-slate-600">
                            {l.cost} · {l.account}
                          </span>
                        </td>
                        <td>{usd(l.prior)}</td>
                        <td>{usd(l.requested)}</td>
                        <td>{usd(l.allocated)}</td>
                        <td>
                          {usd(l.allocated - l.requested)} ({percent(l.allocated - l.requested, l.requested)})
                        </td>
                        <td>
                          <Badge tone={budgetTone(l.status)}>{budgetStatusName[l.status]}</Badge>
                        </td>
                      </tr>
                    )),
                  ]
                })}
              </DataTable>
            </div>
          ) : (
            <Empty title="No site budgets" detail="No budget lines exist in this country or site filter." />
          )}
        </div>
      )}
    </div>
  )
}

function Queue({
  entries,
  title,
  detail,
  action,
  onSelect,
  headerExtra,
}: {
  entries: PO[]
  title: string
  detail: string
  action?: (p: PO) => void
  onSelect?: (p: PO) => void
  headerExtra?: React.ReactNode
}) {
  const [sort, setSort] = useState('Recent first')
  const sorted = [...entries].sort((a, b) => (sort === 'Highest amount' ? b.amount - a.amount : b.date.localeCompare(a.date)))
  if (!entries.length) {
    return (
      <div className="grid gap-4">
        {headerExtra && (
          <div className={`${panel} flex flex-wrap items-center justify-between gap-3 px-4 py-4`}>
            <div>
              <h2 className="text-lg font-semibold">{title}</h2>
              <p className="mt-1 text-slate-600">{detail}</p>
            </div>
            <div>{headerExtra}</div>
          </div>
        )}
        <Empty title={`${title}: no requests`} detail="New requests will appear here as they move through the simulation." />
      </div>
    )
  }
  const clickHandler = onSelect ?? action
  return (
    <div className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-slate-600">{detail}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex flex-wrap items-center gap-2">
            Sort{' '}
            <select className={`${input} w-auto`} value={sort} onChange={(e) => setSort(e.target.value)}>
              <option>Recent first</option>
              <option>Highest amount</option>
            </select>
          </label>
          {headerExtra}
        </div>
      </div>
      <DataTable headers={['Request', 'Supplier / Description', 'Site', 'Amount (USD)', 'Status', ...(action ? ['Action'] : onSelect ? ['Details'] : ['PO / Note'])]}>
        {sorted.map((p) => (
          <tr
            key={p.id}
            onClick={clickHandler ? () => clickHandler(p) : undefined}
            className={clickHandler ? 'cursor-pointer transition-colors hover:bg-blue-50/40' : undefined}
          >
            <td className="whitespace-nowrap">
              <strong>{p.poNumber ?? p.id}</strong>
              <span className="block text-slate-600">{p.poNumber ? `${p.id} · ` : ''}{date(p.date)}</span>
            </td>
            <td>
              <strong>{p.supplier}</strong>
              <span className="block text-slate-600">{p.description}</span>
            </td>
            <td>{p.dc}</td>
            <td>{usd(p.amount)}</td>
            <td>
              <Badge tone={stateTone(p.status)}>{statusName[p.status]}</Badge>
              {p.flags.length > 0 && <span className="mt-1 block text-amber-900">{p.flags.length} flagged</span>}
            </td>
            <td onClick={(e) => e.stopPropagation()}>
              {action ? (
                <button className={button} aria-label={`Review ${p.id}`} onClick={() => action(p)}>
                  {p.status === 'ready' ? 'Run RPA' : 'Review'}
                </button>
              ) : onSelect ? (
                <button className={button} aria-label={`View details for ${p.id}`} onClick={() => onSelect(p)}>
                  View Details
                </button>
              ) : (
                p.poNumber ?? p.notes.at(-1) ?? '—'
              )}
            </td>
          </tr>
        ))}
      </DataTable>
    </div>
  )
}

function Review({
  po,
  mode,
  close,
  workspace,
  command,
  busy,
}: {
  po: PO
  mode: 'exception' | 'finance' | 'rpa'
  close: () => void
  workspace: Workspace
  command: Command
  busy: boolean
}) {
  const [note, setNote] = useState('')
  const [system, setSystem] = useState('ProcureWeb')
  const [poNumber, setPONumber] = useState('')
  const [amount, setAmount] = useState('')
  const [ran, setRan] = useState(false)
  const [error, setError] = useState(false)
  const available = metrics(
    workspace.lines.filter((l) => l.code === po.code),
    workspace.pos.filter((x) => x.id !== po.id),
  ).available
  const over = po.amount > available || po.flags.includes('Budget Overrun Flag')
  async function save(kind: string, success: string) {
    setError(false)
    if (await command(kind, { id: po.id, note, system, poNumber, amount }, success)) close()
    else setError(true)
  }
  return (
    <Modal title={mode === 'rpa' ? 'Simulated PO automation' : `Review ${po.id}`} onClose={close}>
      <div className="space-y-4">
        <div className="rounded-lg bg-slate-50 p-4">
          <h3 className="font-semibold">
            {po.supplier} · {po.dc}
          </h3>
          <p className="mt-1 text-slate-700">
            {po.sku} — {po.description}
          </p>
          <p className="mt-1 text-slate-700">
            {po.qty} × {po.currency} {po.unit} · {po.start} to {po.end}
          </p>
          <p className="mt-1 text-slate-700">
            {po.requester} → {po.approver}
          </p>
          <p className="mt-2 font-semibold tabular-nums">
            {usd(po.amount)} USD · {po.code}
          </p>
          {po.items?.length ? (
            <div className="mt-3 space-y-1.5 border-t border-slate-200 pt-2 text-xs">
              {po.items.map((it, idx) => (
                <div key={it.id || idx} className="flex flex-wrap justify-between gap-2 text-slate-700">
                  <span>
                    #{idx + 1} {it.name} ({it.sku}) → {it.summary} · {it.account}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {it.qty} × {usd(it.unitUSD)} = {usd(it.totalUSD)}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {po.flags.length ? po.flags.map((f) => <Badge key={f} tone="amber">{f}</Badge>) : <Badge tone="green">No policy flags</Badge>}
        </div>
        {po.notes.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-slate-700">
            {po.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="rounded border border-red-200 bg-red-50 p-2 text-red-900">
            The update was not saved. Check the fields or close and refresh the queue.
          </p>
        )}
        {mode === 'rpa' ? (
          <>
            <p className="text-slate-600">
              Run a simulated purchase order in ProcureWeb or SAP Ariba. No external system will be contacted.
            </p>
            <label className="grid gap-1 font-semibold">
              Procurement system
              <select
                className={input}
                value={system}
                onChange={(e) => {
                  setSystem(e.target.value)
                  setRan(false)
                }}
              >
                <option>ProcureWeb</option>
                <option>SAP Ariba</option>
              </select>
            </label>
            <button
              className={button}
              disabled={busy}
              onClick={() => {
                setRan(true)
                setPONumber(`PO-${po.id.replace('REQ-', '27')}`)
                setAmount(String(po.amount))
              }}
            >
              <Icon name="bolt" size={17} />
              Run simulated RPA
            </button>
            {ran && (
              <>
                <p role="status" className="text-emerald-800">
                  Simulation complete. Confirm the generated PO details below.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 font-semibold">
                    Confirm PO #
                    <input className={input} value={poNumber} onChange={(e) => setPONumber(e.target.value)} maxLength={40} />
                  </label>
                  <label className="grid gap-1 font-semibold">
                    Confirm amount (USD)
                    <input
                      className={input}
                      type="number"
                      min="0"
                      step=".01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </label>
                </div>
                <button
                  className={primary}
                  disabled={busy || !/^[A-Z0-9][A-Z0-9-]{3,39}$/i.test(poNumber.trim()) || Number(amount) !== po.amount}
                  onClick={() => save('commit', `${poNumber} created and committed to the budget.`)}
                >
                  Create PO &amp; Commit to Budget DB
                </button>
              </>
            )}
          </>
        ) : (
          <>
            {mode === 'finance' && (
              <div className={`rounded-lg border p-3 ${over ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-slate-200 bg-white'}`}>
                <strong>Available before this request: {usd(available)}</strong>
                <p>
                  After this request: {usd(round(available - po.amount))}
                  {over ? ' · Budget override note required' : ''}
                </p>
              </div>
            )}
            <label className="grid gap-1 font-semibold">
              {mode === 'exception' ? 'Justification (required)' : 'Finance override / hold notes'}
              <textarea
                className={input}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={800}
                rows={3}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {mode === 'exception' ? (
                <button
                  className={primary}
                  disabled={busy || !note.trim()}
                  onClick={() => save('forward', `${po.id} forwarded to Finance.`)}
                >
                  Accept &amp; Forward to Finance
                </button>
              ) : (
                <>
                  <button
                    className={primary}
                    disabled={busy || (over && !note.trim())}
                    onClick={() => save('approve', `${po.id} approved and routed to Buy Desk.`)}
                  >
                    Approve &amp; Route to Buy Desk
                  </button>
                  <button
                    className={button}
                    disabled={busy || !note.trim()}
                    onClick={() => save('hold', `${po.id} placed on hold.`)}
                  >
                    Return/Hold
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

function AllocateBudgetModal({
  line,
  busy,
  command,
  close,
}: {
  line: Line
  busy: boolean
  command: Command
  close: () => void
}) {
  const [allocated, setAllocated] = useState(
    String(line.allocated > 0 ? line.allocated : (line.countryOverride ?? line.requested)),
  )
  const val = Number(allocated)
  const invalid = !Number.isFinite(val) || val < 0 || val > 1e9

  return (
    <Modal title={`Approve Budget · ${line.code}`} onClose={close}>
      <div className="grid gap-4">
        <div className="rounded-lg bg-slate-50 p-4 text-slate-700">
          <p className="font-semibold text-ink">
            {line.dc} · {line.summary}
          </p>
          <p className="mt-1">
            {line.cost} ({line.account})
          </p>
          <div className="mt-3 grid grid-cols-3 gap-3 border-t border-slate-200 pt-3 tabular-nums">
            <div>
              <span className="text-xs text-slate-500">Past Year (FY26)</span>
              <p className="font-semibold text-ink">{usd(line.prior)}</p>
            </div>
            <div>
              <span className="text-xs text-slate-500">DC Asked (FY27)</span>
              <p className="font-semibold text-ink">{usd(line.requested)}</p>
            </div>
            <div>
              <span className="text-xs text-slate-500">Country Override</span>
              <p className="font-semibold text-[#005a9e]">
                {line.countryOverride !== undefined ? usd(line.countryOverride) : '—'}
              </p>
            </div>
          </div>
        </div>

        <label className="grid gap-1 font-semibold">
          CFO / Finance Allocated Amount (USD)
          <input
            type="number"
            min="0"
            step="0.01"
            className={input}
            value={allocated}
            onChange={(e) => setAllocated(e.target.value)}
          />
        </label>

        {Number.isFinite(val) && (
          <p className="text-xs text-slate-600 tabular-nums">
            Variance vs asked: {usd(val - line.requested)} ({percent(val - line.requested, line.requested)})
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          {line.status === 'finance_review' && (
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={async () => {
                if (await command('submit_cfo', { code: line.code }, `${line.code} marked as Submitted for CFO.`)) {
                  close()
                }
              }}
            >
              Mark Submitted for CFO
            </button>
          )}
          <button
            type="button"
            className={primary}
            disabled={busy || invalid}
            onClick={async () => {
              if (
                await command(
                  'approve_budget',
                  { code: line.code, allocated: val },
                  `${line.code} Finance Approved with ${usd(val)} allocated.`,
                )
              ) {
                close()
              }
            }}
          >
            Approve &amp; Allocate
          </button>
        </div>
      </div>
    </Modal>
  )
}

function csvDownload(name: string, rows: (string | number)[][]) {
  const csv = rows.map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}
const mantis = [
  'Region',
  'Country',
  'DC Short Code',
  'Profit Center',
  'Fiscal Year',
  'Currency',
  'Budget Status',
  'Operational Taxonomy',
  'Cost Type Summary',
  'Cost Type',
  'Account Code',
  'FY26 Budget',
  'FY27 Asked',
  'CFO Allocated',
  'Committed POs',
  'In-Flight',
  'Available',
  ...months,
]
function CFOImport({ lines, close, busy, command }: { lines: Line[]; close: () => void; busy: boolean; command: Command }) {
  const [amounts, setAmounts] = useState<Record<string, number> | null>(null)
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  async function parse(file?: File) {
    setAmounts(null)
    setError('')
    setFileName(file?.name ?? '')
    if (!file) return
    if (file.size > 500000) {
      setError('Choose a CSV smaller than 500 KB.')
      return
    }
    try {
      const [header, ...rows] = (await file.text()).trim().split(/\r?\n/)
      const cells = (s: string) => s.split(',').map((v) => v.trim().replace(/^"|"$/g, ''))
      if (cells(header).join(',') !== 'Budget Line,CFO Approved USD')
        throw new Error('Use the columns Budget Line and CFO Approved USD.')
      const next: Record<string, number> = {}
      for (const row of rows) {
        if (!row.trim()) continue
        const [key, v, extra] = cells(row)
        if (
          !lines.some((l) => l.code === key) ||
          Object.hasOwn(next, key) ||
          extra !== undefined ||
          !v ||
          !/^\d+(?:\.\d{1,2})?$/.test(v) ||
          Number(v) > 1e9
        )
          throw new Error(`Invalid or duplicate row: ${key || '(blank)'}.`)
        next[key] = Number(v)
      }
      if (Object.keys(next).length !== lines.length) throw new Error('Every budget line must appear exactly once.')
      setAmounts(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to read this file.')
    }
  }
  return (
    <Modal title="Import CFO Approved Budget" onClose={close}>
      <div className="grid gap-4">
        <p className="text-slate-700">
          Import final USD allocations for all {lines.length} APAC budget lines. This locks the FY27 baseline and notifies Country Leads and DC Requesters.
        </p>
        <button
          className={`${button} justify-self-start`}
          onClick={() =>
            csvDownload('FY27-CFO-allocation-template.csv', [
              ['Budget Line', 'CFO Approved USD'],
              ...lines.map((l) => [l.code, l.allocated > 0 ? l.allocated : l.requested]),
            ])
          }
        >
          <Icon name="download" size={17} />
          Download CFO CSV template
        </button>
        <label className="grid gap-1 font-semibold">
          CFO allocation CSV
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => void parse(e.target.files?.[0])}
            className={`${input} file:mr-3 file:font-semibold`}
          />
        </label>
        {error && (
          <p role="alert" className="text-red-900">
            {error}
          </p>
        )}
        {amounts && (
          <p role="status" className="text-emerald-800">
            {fileName}: {Object.keys(amounts).length} valid rows ·{' '}
            {usd(Object.values(amounts).reduce((a, b) => a + b, 0))} USD.
          </p>
        )}
        <button
          className={`${primary} justify-self-end`}
          disabled={!amounts || busy}
          onClick={async () => {
            if (
              amounts &&
              (await command(
                'baseline',
                { amounts },
                'CFO approved budget imported and locked. Country Leads and DC Requesters were notified.',
              ))
            )
              close()
            else setError('The file could not be committed. Check if the baseline was already locked.')
          }}
        >
          <Icon name="lock" size={16} />
          Lock CFO baseline
        </button>
      </div>
    </Modal>
  )
}

function FinanceBudget({ workspace, busy, command }: SubProps) {
  const [filter, setFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [editingLine, setEditingLine] = useState<Line | null>(null)
  const lines = workspace.lines.filter(
    (l) => (!filter || l.dc === filter) && (!statusFilter || l.status === statusFilter),
  )

  function exportMantis() {
    csvDownload('BizOps-MANTIS-FY27.csv', [
      mantis,
      ...lines.map((l) => {
        const s = sites[l.dc]
        const m = metrics([l], workspace.pos)
        return [
          'APAC',
          s.country,
          l.dc,
          s.center,
          'FY27',
          'USD',
          budgetStatusName[l.status],
          l.taxonomy,
          l.summary,
          l.cost,
          l.account,
          l.prior,
          l.requested,
          l.allocated,
          round(m.committed),
          round(m.inFlight),
          m.available,
          ...monthly(l.allocated),
        ]
      }),
    ])
  }

  return (
    <div className="grid gap-4">
      <div className={`${panel} flex flex-wrap items-center justify-between gap-3 p-4`}>
        <div>
          <h2 className="text-lg font-semibold">Budget Approval, Management &amp; MANTIS</h2>
          <p className="mt-1 text-slate-600">
            {workspace.locked
              ? `Final CFO baseline locked on ${date(workspace.locked)}.`
              : 'Review FY27 asked vs FY26 prior, submit for CFO, allocate approved budgets, and export MANTIS.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className={`${input} w-auto`} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All APAC sites</option>
            {Object.keys(sites).map((dc) => (
              <option key={dc}>{dc}</option>
            ))}
          </select>
          <select className={`${input} w-auto`} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All budget statuses</option>
            <option value="finance_review">Finance Review</option>
            <option value="submitted_cfo">Submitted for CFO</option>
            <option value="finance_approved">Finance Approved</option>
          </select>
        </div>
      </div>

      <div className={`${panel} flex flex-wrap gap-2 p-4`}>
        <span className="mr-2 self-center font-semibold">Country submissions</span>
        {countries.map((c) => (
          <Badge key={c} tone={workspace.submitted[c] ? 'green' : 'neutral'}>
            {c}: {workspace.submitted[c] ? 'Submitted' : 'Pending'}
          </Badge>
        ))}
      </div>

      <BudgetListingTable
        lines={lines}
        pos={workspace.pos}
        showSite
        renderAction={(line) => (
          <button type="button" className={button} disabled={busy} onClick={() => setEditingLine(line)}>
            {line.status === 'finance_approved' ? 'Edit Allocation' : 'Review / Allocate'}
          </button>
        )}
      />

      <BudgetTree lines={lines} pos={workspace.pos} detailed />

      <div className={`${panel} sticky bottom-0 z-10 flex flex-wrap justify-between gap-3 p-4 shadow-[0_-3px_14px_#152f4810]`}>
        <span className="self-center text-slate-600">FY27 · {lines.length} displayed budget lines · USD</span>
        <div className="flex flex-wrap gap-2">
          <button className={button} disabled={!lines.length} onClick={exportMantis}>
            <Icon name="download" size={17} />
            Download MANTIS CSV
          </button>
          <button
            className={primary}
            disabled={!!workspace.locked || !workspace.lines.length || busy}
            onClick={() => setImportOpen(true)}
          >
            <Icon name={workspace.locked ? 'lock' : 'upload'} size={17} />
            {workspace.locked ? 'CFO baseline locked' : 'Import CFO Approved Budget'}
          </button>
        </div>
      </div>
      {importOpen && <CFOImport lines={workspace.lines} busy={busy} command={command} close={() => setImportOpen(false)} />}
      {editingLine && (
        <AllocateBudgetModal
          line={editingLine}
          busy={busy}
          command={command}
          close={() => setEditingLine(null)}
        />
      )}
    </div>
  )
}

export function Operations({
  profile,
  workspace,
  view,
  setView,
  busy,
  command,
}: SubProps & { view: string; setView: (v: string) => void }) {
  const props = { workspace, profile, busy, command }
  const [selected, setSelected] = useState('')
  const [detailId, setDetailId] = useState('')
  const [buySubTab, setBuySubTab] = useState<'exceptions' | 'rpa' | 'committed'>('exceptions')

  const exceptions = workspace.pos.filter((p) => p.status === 'exception')
  const ready = workspace.pos.filter((p) => p.status === 'ready')
  const committed = workspace.pos.filter((p) => p.status === 'committed')
  const approvals = workspace.pos.filter((p) => p.status === 'finance' || p.status === 'held')
  const allOtherPOs = workspace.pos.filter((p) => p.status !== 'finance' && p.status !== 'held')
  const po = workspace.pos.find((p) => p.id === selected)
  const detailPO = workspace.pos.find((p) => p.id === detailId)
  const detailLine = detailPO ? workspace.lines.find((l) => l.code === detailPO.code) : undefined

  return (
    <>
      {profile.role === 'requester' && <Requester {...props} tab={view} onNavigate={setView} />}

      {profile.role === 'country' && <CountryWorkspace {...props} />}

      {profile.role === 'buy' && (
        <div>
          <SubTabBar
            tabs={[
              { id: 'exceptions', label: 'Exceptions', count: exceptions.length },
              { id: 'rpa', label: 'Ready for PO & RPA', count: ready.length },
              { id: 'committed', label: 'Committed POs', count: committed.length },
            ]}
            active={buySubTab}
            onChange={(id) => {
              setSelected('')
              setBuySubTab(id as 'exceptions' | 'rpa' | 'committed')
            }}
          />
          {buySubTab === 'exceptions' && (
            <Queue
              entries={exceptions}
              title="Exception queue"
              detail="Review DNP, PO rate, and supplier rate card exceptions before sending to Finance."
              action={(p) => setSelected(p.id)}
            />
          )}
          {buySubTab === 'rpa' && (
            <Queue
              entries={ready}
              title="Ready for PO creation"
              detail="Run simulated procurement automation against Finance-approved requests."
              action={(p) => setSelected(p.id)}
            />
          )}
          {buySubTab === 'committed' && (
            <Queue
              entries={committed}
              title="Committed purchase orders"
              detail="These POs have been posted to the corresponding budget lines."
              onSelect={(p) => setDetailId(p.id)}
            />
          )}
        </div>
      )}

      {profile.role === 'finance' &&
        (view === 'budget' ? (
          <FinanceBudget {...props} />
        ) : (
          <div className="grid gap-4">
            <Queue
              entries={approvals}
              title="Finance PO approval queue"
              detail="Review available budget and approve or hold operational requests."
              action={(p) => setSelected(p.id)}
            />
            <Queue
              entries={allOtherPOs}
              title="Other APAC POs (Exceptions, Ready & Committed)"
              detail="Read-only visibility across requests outside the Finance approval queue."
              onSelect={(p) => setDetailId(p.id)}
            />
          </div>
        ))}

      {po && (
        <Review
          key={po.id}
          po={po}
          mode={profile.role === 'finance' ? 'finance' : po.status === 'exception' ? 'exception' : 'rpa'}
          close={() => setSelected('')}
          workspace={workspace}
          command={command}
          busy={busy}
        />
      )}
      {detailPO && <PODetailModal po={detailPO} line={detailLine} close={() => setDetailId('')} />}
    </>
  )
}
