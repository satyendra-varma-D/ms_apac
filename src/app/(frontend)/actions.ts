'use server'

import type { PublicUser } from '@/lib/accounts'
import { toPublicUser } from '@/lib/accounts'
import { authenticateCredentials, clearSessionCookie, getSessionUser, setSessionCookie } from '@/lib/auth'
import {
  costSummaryProfiles,
  costTypeSummaries,
  countries,
  emptyWorkspace,
  evaluateLineItem,
  metrics,
  months,
  rates,
  round,
  sites,
  usd,
  validDate,
  type CostTypeSummary,
  type Country,
  type Currency,
  type DC,
  type Line,
  type PO,
  type POLineItem,
  type POLineItemDraft,
  type Profile,
  type Role,
  type Workspace,
} from '@/lib/bizops'
import { appendEvent, readStore, type BizOpsEventPayload } from '@/lib/local-store'

const own = (o: object, k: string) => Object.hasOwn(o, k)
const text = (v: unknown, limit = 240) => (typeof v === 'string' ? v.trim().slice(0, limit) : '')

function apply(s: Workspace, e: BizOpsEventPayload, n: number, date: string) {
  const notify = (message: string, targets: Role[], scope?: string) =>
    s.notices.unshift({ id: n, message, targets, date, scope })
  s.revision = n
  if (e.kind === 'initialize') {
    s.pos.push(...e.payload.pos.map((p) => ({ ...p, notes: [...p.notes], flags: [...p.flags] })))
  } else if (e.kind === 'add_budget') {
    const added = e.payload.lines ?? (e.payload.line ? [e.payload.line] : [])
    for (const rawLine of added) {
      const line = { ...rawLine }
      s.lines.push(line)
    }
    if (added.length === 1) {
      const line = added[0]
      notify(
        `${line.dc} added FY27 budget request ${line.code} (${usd(line.requested)}) for Finance Review.`,
        ['country', 'finance'],
        undefined,
      )
    } else if (added.length > 1) {
      const totalReq = added.reduce((sum, l) => sum + l.requested, 0)
      notify(
        `${added[0].dc} submitted ${added.length} FY27 budget lines (${usd(totalReq)}) for Finance Review.`,
        ['country', 'finance'],
        undefined,
      )
    }
  } else if (e.kind === 'country_budget') {
    const { country, overrides } = e.payload
    const groups = new Map<string, Line[]>()
    for (const l of s.lines) {
      if (sites[l.dc].country !== country) continue
      const key = `${sites[l.dc].dcClass}::${l.summary}`
      groups.set(key, [...(groups.get(key) ?? []), l])
    }
    let grandTotal = 0
    for (const [key, groupLines] of groups.entries()) {
      const target = overrides[key]
      const baseSum = groupLines.reduce((sum, l) => sum + l.requested, 0)
      if (typeof target === 'number' && Number.isFinite(target) && target >= 0) {
        let remaining = round(target)
        groupLines.forEach((l, idx) => {
          if (idx === groupLines.length - 1) {
            l.countryOverride = round(Math.max(0, remaining))
          } else {
            const share = baseSum > 0 ? round((l.requested / baseSum) * target) : round(target / groupLines.length)
            l.countryOverride = share
            remaining = round(remaining - share)
          }
          if (l.status === 'finance_review') l.status = 'submitted_cfo'
        })
        grandTotal = round(grandTotal + target)
      } else {
        for (const l of groupLines) {
          if (l.status === 'finance_review') l.status = 'submitted_cfo'
          grandTotal = round(grandTotal + (l.countryOverride ?? l.requested))
        }
      }
    }
    s.submitted[country] = date
    notify(
      `${country} consolidated and submitted its Class-wise FY27 budget (${usd(grandTotal)}) for CFO approval.`,
      ['finance'],
    )
  } else if (e.kind === 'submit_cfo') {
    const target = s.lines.find((l) => l.code === e.payload.code)
    if (target) {
      target.status = 'submitted_cfo'
      notify(`${target.code} (${target.dc}) was submitted for CFO approval.`, ['finance'])
    }
  } else if (e.kind === 'approve_budget') {
    const target = s.lines.find((l) => l.code === e.payload.code)
    if (target) {
      target.allocated = e.payload.allocated
      target.status = 'finance_approved'
      notify(
        `${target.code} (${target.dc}) is Finance Approved at ${usd(target.allocated)}.`,
        ['country', 'requester'],
        undefined,
      )
    }
  } else if (e.kind === 'raise') {
    const p = { ...e.payload.po, notes: [...e.payload.po.notes], flags: [...e.payload.po.flags] }
    s.pos.unshift(p)
    notify(
      `${p.id} was routed to ${p.status === 'exception' ? 'Buy Desk Exceptions' : 'Finance Review'}.`,
      [p.status === 'exception' ? 'buy' : 'finance'],
    )
  } else if (e.kind === 'submit') {
    s.submitted[e.payload.country] = date
    s.lines = s.lines.map((l) =>
      sites[l.dc].country === e.payload.country && l.status === 'finance_review'
        ? { ...l, status: 'submitted_cfo' }
        : l,
    )
    notify(`${e.payload.country} submitted its FY27 consolidation for CFO review.`, ['finance'])
  } else if (e.kind === 'baseline') {
    const { amounts } = e.payload
    s.lines = s.lines.map((l) => ({
      ...l,
      allocated: amounts[l.code] ?? l.allocated,
      status: 'finance_approved',
    }))
    s.locked = date
    notify('CFO approved the FY27 budget. The new baseline is locked.', ['country', 'requester'])
  } else {
    const { id, note, poNumber, system } = e.payload
    const p = s.pos.find((x) => x.id === id)
    if (!p) return
    if (note) p.notes.push(note)
    if (e.kind === 'forward') {
      p.status = 'finance'
      notify(`${id} cleared exception review.`, ['finance'])
    }
    if (e.kind === 'approve') {
      p.status = 'ready'
      notify(`${id} was approved and is ready for PO creation.`, ['buy'])
    }
    if (e.kind === 'hold') {
      p.status = 'held'
      notify(`${id} was placed on hold by Finance.`, ['requester'], p.dc)
    }
    if (e.kind === 'commit') {
      p.status = 'committed'
      p.poNumber = poNumber
      p.system = system
      notify(`${poNumber} was committed to the ${p.dc} budget.`, ['requester'], p.dc)
    }
  }
}

export async function loadWorkspace(): Promise<Workspace> {
  const { lines, events } = readStore()
  const s: Workspace = {
    ...emptyWorkspace,
    lines: lines.map((l) => ({ ...l })),
    pos: [],
    notices: [],
    submitted: {},
  }
  for (const doc of events) {
    apply(s, doc, doc.revision, doc.createdAt)
  }
  return s
}

export async function scopeWorkspace(s: Workspace, p: Profile): Promise<Workspace> {
  const includes = (dc: DC) =>
    p.role === 'requester' ? dc === p.scope : p.role === 'country' ? sites[dc].country === p.scope : true
  return {
    ...s,
    lines: s.lines.filter((l) => includes(l.dc)),
    pos: s.pos.filter((po) => includes(po.dc)),
    submitted:
      p.role === 'country'
        ? { [p.scope]: s.submitted[p.scope as Country] }
        : p.role === 'finance'
          ? s.submitted
          : {},
    notices: s.notices
      .filter((n) => n.targets.includes(p.role) && (!n.scope || n.scope === p.scope))
      .slice(0, 20),
  }
}

export async function loginAction(
  email: string,
  password: string,
  rememberMe = true,
): Promise<{ user: PublicUser; state: Workspace } | { error: string }> {
  const cleanEmail = text(email, 160)
  const cleanPassword = typeof password === 'string' ? password.slice(0, 160) : ''
  if (!cleanEmail || !cleanPassword) {
    return { error: 'Enter both email and password.' }
  }
  const account = authenticateCredentials(cleanEmail, cleanPassword)
  if (!account) {
    return { error: 'Invalid email or password. Check your user credentials and try again.' }
  }
  await setSessionCookie(account.id, Boolean(rememberMe))
  const user = toPublicUser(account)
  const state = await scopeWorkspace(await loadWorkspace(), user.profile)
  return { user, state }
}

export async function logoutAction(): Promise<{ ok: true }> {
  await clearSessionCookie()
  return { ok: true }
}

export async function readWorkspace(): Promise<
  { user: PublicUser; state: Workspace } | { error: string; unauthenticated?: boolean }
> {
  const user = await getSessionUser()
  if (!user) {
    return { error: 'Please sign in to access your workspace.', unauthenticated: true }
  }
  try {
    const state = await scopeWorkspace(await loadWorkspace(), user.profile)
    return { user, state }
  } catch {
    return { error: 'The shared simulation could not be reached. Please try again.' }
  }
}

export async function runCommand(
  command: string,
  input: Record<string, unknown>,
): Promise<{ state: Workspace } | { error: string; unauthenticated?: boolean }> {
  const user = await getSessionUser()
  if (!user) {
    return { error: 'Your session has expired. Please sign in again.', unauthenticated: true }
  }
  if (!input || typeof input !== 'object') {
    return { error: 'Invalid simulation request.' }
  }
  const p = user.profile
  try {
    const s = await loadWorkspace()
    const invalid = (error: string) => ({ error })
    let e: BizOpsEventPayload
    if (command === 'add_budget' && (p.role === 'requester' || p.role === 'country')) {
      const rawRows = Array.isArray(input.rows) ? input.rows : [input]
      if (!rawRows.length || rawRows.length > 25) {
        return invalid('Add at least one budget row.')
      }
      const createdLines: Line[] = []
      const usedCodes = new Set(s.lines.map((l) => l.code))
      for (let i = 0; i < rawRows.length; i++) {
        const row = rawRows[i] as Record<string, unknown> | null
        if (!row || typeof row !== 'object') return invalid(`Invalid budget row #${i + 1}.`)
        const dcInput = text(row.dc)
        const dc = (p.role === 'requester' ? p.scope : dcInput) as DC
        if (!own(sites, dc)) return invalid(`Row #${i + 1}: select a valid data center.`)
        if (p.role === 'country' && sites[dc].country !== p.scope) {
          return invalid(`Row #${i + 1}: select a data center within your country scope.`)
        }
        const summary = text(row.summary) as CostTypeSummary
        if (!(costTypeSummaries as readonly string[]).includes(summary)) {
          return invalid(`Row #${i + 1}: choose one of the 7 Cost Type Summaries.`)
        }
        const profileDefaults = costSummaryProfiles[summary]
        const cost = text(row.cost, 120) || profileDefaults.cost
        const account = text(row.account, 120) || profileDefaults.account
        const taxonomy = text(row.taxonomy, 160) || profileDefaults.taxonomy
        const priorNum = Number(row.prior)
        const requestedNum = Number(row.requested)
        if (!Number.isFinite(priorNum) || priorNum < 0 || priorNum > 1e9) {
          return invalid(`Row #${i + 1}: enter a valid FY26 budget (0 or greater).`)
        }
        if (!Number.isFinite(requestedNum) || requestedNum <= 0 || requestedNum > 1e9) {
          return invalid(`Row #${i + 1}: enter a valid positive FY27 budget amount.`)
        }
        const tag = summary.replace(/[^A-Z]/gi, '').slice(0, 3).toUpperCase() || 'BUD'
        const seq = 6100 + s.lines.length + createdLines.length + s.revision + 1
        let code = `${dc}-${tag}-${seq}`
        while (usedCodes.has(code)) {
          code = `${code}A`
        }
        usedCodes.add(code)
        createdLines.push({
          code,
          dc,
          summary,
          cost,
          account,
          taxonomy,
          prior: round(priorNum),
          requested: round(requestedNum),
          allocated: 0,
          status: 'finance_review',
        })
      }
      e = { kind: 'add_budget', payload: { lines: createdLines } }
    } else if (command === 'country_budget' && p.role === 'country') {
      const country = p.scope as Country
      const countryLines = s.lines.filter((l) => sites[l.dc].country === country)
      if (!countryLines.length) return invalid('No DC budget lines exist in this country.')
      const rawOverrides = input.overrides as Record<string, unknown> | null
      if (!rawOverrides || typeof rawOverrides !== 'object') {
        return invalid('Invalid country budget overrides payload.')
      }
      const overrides: Record<string, number> = {}
      for (const l of countryLines) {
        const key = `${sites[l.dc].dcClass}::${l.summary}`
        if (own(overrides, key)) continue
        const rawVal = rawOverrides[key]
        if (rawVal === undefined) continue
        const num = Number(rawVal)
        if (!Number.isFinite(num) || num < 0 || num > 1e9) {
          return invalid(`Invalid override amount for ${sites[l.dc].dcClass} · ${l.summary}.`)
        }
        overrides[key] = round(num)
      }
      e = { kind: 'country_budget', payload: { country, overrides } }
    } else if (command === 'submit_cfo' && (p.role === 'country' || p.role === 'finance')) {
      const code = text(input.code, 80)
      const target = s.lines.find((l) => l.code === code)
      if (!target) return invalid('Budget line not found.')
      if (p.role === 'country' && sites[target.dc].country !== p.scope) {
        return invalid('You can only submit budget lines in your country.')
      }
      if (target.status !== 'finance_review') {
        return invalid('Only lines in Finance Review can be submitted for CFO approval.')
      }
      e = { kind: 'submit_cfo', payload: { code } }
    } else if (command === 'approve_budget' && p.role === 'finance') {
      const code = text(input.code, 80)
      const target = s.lines.find((l) => l.code === code)
      if (!target) return invalid('Budget line not found.')
      const allocatedNum = Number(input.allocated)
      if (!Number.isFinite(allocatedNum) || allocatedNum < 0 || allocatedNum > 1e9) {
        return invalid('Enter a valid allocated USD amount.')
      }
      e = { kind: 'approve_budget', payload: { code, allocated: round(allocatedNum) } }
    } else if (command === 'raise' && p.role === 'requester') {
      const dc = p.scope as DC
      const dcLines = s.lines.filter((l) => l.dc === dc)
      const currency = text(input.currency) as Currency
      if (!own(rates, currency)) return invalid('Select a valid currency.')
      const supplier = text(input.supplier, 200)
      const requester = text(input.requester, 160)
      const approver = text(input.approver, 160)
      const fiscalYear = text(input.fiscalYear, 16) || 'FY27'
      const deliveryMonth = text(input.deliveryMonth, 16)
      const description = text(input.description, 400)
      const quoteAmountNum = Number(input.quoteAmount)
      const quoteValidity = text(input.quoteValidity, 20)
      const start = text(input.start, 20)
      const end = text(input.end, 20)
      const quote = text(input.quote, 240)
      const comments = text(input.comments, 800)

      if (!supplier || !requester || !approver || !description) {
        return invalid('Complete Supplier, Requester, Approver, and Description.')
      }
      if (!['FY26', 'FY27', 'FY28'].includes(fiscalYear)) {
        return invalid('Select a valid Fiscal Year.')
      }
      if (!(months as readonly string[]).includes(deliveryMonth)) {
        return invalid('Select a valid Month of delivery.')
      }
      if (!Number.isFinite(quoteAmountNum) || quoteAmountNum <= 0 || quoteAmountNum > 1e9) {
        return invalid('Enter a valid positive Quote Amount.')
      }
      if (!validDate(quoteValidity)) {
        return invalid('Enter a valid Quote Validity date.')
      }
      if (!validDate(start) || !validDate(end) || end < start) {
        return invalid('Enter a valid Work start date and Work completion date.')
      }

      const rawItems = Array.isArray(input.items) ? input.items : []
      if (!rawItems.length || rawItems.length > 25) {
        return invalid('Add at least one line item to submit a PO request.')
      }

      const evaluatedItems: POLineItem[] = []
      const flagSet = new Set<string>()
      if (/dnp|restricted|hold\b/i.test(supplier)) {
        flagSet.add('DNP Check')
      }

      for (let i = 0; i < rawItems.length; i++) {
        const raw = rawItems[i] as Record<string, unknown> | null
        if (!raw || typeof raw !== 'object') return invalid(`Invalid line item #${i + 1}.`)
        const name = text(raw.name, 200)
        const sku = text(raw.sku, 80)
        const qty = text(raw.qty, 20)
        const unit = text(raw.unit, 20)
        const budgetCode = text(raw.budgetCode, 80)
        const comment = text(raw.comment, 400)

        if (!name || !sku || !budgetCode) {
          return invalid(`Line item #${i + 1}: enter Name, SKU, and Budget Line mapping.`)
        }
        const qtyNum = Number(qty)
        const unitNum = Number(unit)
        if (!Number.isInteger(qtyNum) || qtyNum < 1 || !Number.isFinite(unitNum) || unitNum <= 0) {
          return invalid(`Line item #${i + 1}: enter a whole quantity and valid positive unit price.`)
        }
        const mappedLine = dcLines.find((l) => l.code === budgetCode)
        if (!mappedLine) {
          return invalid(`Line item #${i + 1}: select a valid budget line for ${dc}.`)
        }

        const draftItem: POLineItemDraft = {
          id: text(raw.id, 40) || `item-${i + 1}`,
          name,
          sku,
          qty: String(qtyNum),
          unit: String(unitNum),
          budgetCode,
          comment,
        }
        const evalResult = evaluateLineItem(draftItem, supplier, currency, dcLines, s.pos)
        if (evalResult.pastPOStatus === 'blocked') {
          return invalid(
            `Line item "${name}" (${sku}) is blocked: no matching Past PO data found. Select a matched past PO item/SKU.`,
          )
        }
        for (const f of evalResult.flags) flagSet.add(f)

        evaluatedItems.push({
          ...draftItem,
          totalUSD: evalResult.totalUSD,
          unitUSD: evalResult.unitUSD,
          summary: mappedLine.summary,
          cost: mappedLine.cost,
          account: mappedLine.account,
          aiRecommendedCode: evalResult.aiRecommendedLine?.code,
          aiRecommendedSummary: evalResult.aiRecommendedSummary,
          supplierCardStatus: evalResult.supplierCardStatus,
          supplierCardRefUSD: evalResult.supplierCardRefUSD,
          supplierCardDeltaPct: evalResult.supplierCardDeltaPct,
          pastPOStatus: evalResult.pastPOStatus,
          pastPORefUSD: evalResult.pastPORefUSD,
          pastPORefId: evalResult.pastPORefId,
          pastPODeltaPct: evalResult.pastPODeltaPct,
          flags: evalResult.flags,
        })
      }

      const totalAmount = round(evaluatedItems.reduce((sum, it) => sum + it.totalUSD, 0))
      if (totalAmount <= 0 || totalAmount > 1e9) {
        return invalid('Total PO amount must be greater than $0 and within $1B.')
      }

      const byBudgetCode = new Map<string, number>()
      for (const it of evaluatedItems) {
        byBudgetCode.set(it.budgetCode, round((byBudgetCode.get(it.budgetCode) ?? 0) + it.totalUSD))
      }
      for (const [bCode, lineSum] of byBudgetCode.entries()) {
        const bLine = dcLines.find((l) => l.code === bCode)
        if (bLine && lineSum > metrics([bLine], s.pos).available) {
          flagSet.add('Budget Overrun Flag')
        }
      }

      const flags = [...flagSet]
      const first = evaluatedItems[0]
      const po: PO = {
        id: `REQ-${String(1040 + s.revision).padStart(5, '0')}`,
        dc,
        region: 'APAC',
        fiscalYear,
        deliveryMonth,
        quoteAmount: round(quoteAmountNum),
        quoteValidity,
        code: first.budgetCode,
        currency,
        quote,
        supplier,
        requester,
        approver,
        sku: evaluatedItems.length === 1 ? first.sku : `${first.sku} (+${evaluatedItems.length - 1})`,
        description,
        qty: String(evaluatedItems.reduce((sum, it) => sum + Number(it.qty), 0)),
        unit: String(round(totalAmount / Math.max(1, evaluatedItems.reduce((sum, it) => sum + Number(it.qty), 0)))),
        start,
        end,
        amount: totalAmount,
        flags,
        status: flags.some((f) => f !== 'Budget Overrun Flag') ? 'exception' : 'finance',
        date: new Date().toISOString(),
        notes: comments ? [`Requester: ${comments}`] : [],
        comments,
        items: evaluatedItems,
      }
      e = { kind: 'raise', payload: { po } }
    } else if (command === 'submit' && p.role === 'country') {
      const country = p.scope as Country
      if (!s.lines.some((l) => sites[l.dc].country === country) || s.submitted[country]) {
        return invalid('No new consolidation is available to submit.')
      }
      e = { kind: 'submit', payload: { country } }
    } else if (command === 'baseline' && p.role === 'finance') {
      if (s.locked || !s.lines.length) {
        return invalid('The baseline is already locked or no budget lines are available.')
      }
      const values = input.amounts as Record<string, unknown> | null
      if (!values || typeof values !== 'object' || Object.keys(values).length !== s.lines.length) {
        return invalid('Include a CFO allocation for every budget line.')
      }
      const amounts: Record<string, number> = {}
      for (const l of s.lines) {
        const value = values[l.code]
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e9) {
          return invalid(`Invalid allocation for ${l.code}.`)
        }
        amounts[l.code] = round(value)
      }
      e = { kind: 'baseline', payload: { amounts } }
    } else {
      const po = s.pos.find((x) => x.id === text(input.id))
      if (!po) return invalid('The request is no longer available.')
      const note = text(input.note, 800)
      const entry = { id: po.id, note }
      if (command === 'forward' && p.role === 'buy' && po.status === 'exception' && note) {
        e = { kind: 'forward', payload: { ...entry, note: `Buy Desk: ${note}` } }
      } else if (
        (command === 'approve' || command === 'hold') &&
        p.role === 'finance' &&
        (po.status === 'finance' || po.status === 'held')
      ) {
        const available = metrics(
          s.lines.filter((l) => l.code === po.code),
          s.pos.filter((x) => x.id !== po.id),
        ).available
        if (!note && (command === 'hold' || po.amount > available || po.flags.includes('Budget Overrun Flag'))) {
          return invalid('Enter a Finance note for a hold or budget override.')
        }
        e = { kind: command, payload: { ...entry, note: note ? `Finance: ${note}` : '' } }
      } else if (command === 'commit' && p.role === 'buy' && po.status === 'ready') {
        const poNumber = text(input.poNumber, 40).toUpperCase()
        const system = text(input.system)
        if (!/^[A-Z0-9][A-Z0-9-]{3,39}$/.test(poNumber) || s.pos.some((x) => x.poNumber === poNumber)) {
          return invalid('Enter a valid, unique PO number.')
        }
        if (Number(input.amount) !== po.amount || !['ProcureWeb', 'SAP Ariba'].includes(system)) {
          return invalid('Confirm the exact Finance-approved USD amount and procurement system.')
        }
        e = {
          kind: 'commit',
          payload: {
            ...entry,
            poNumber,
            system,
            note: `${system}: simulated PO ${poNumber} created.`,
          },
        }
      } else {
        return invalid('This action is unavailable for the current role or request status.')
      }
    }
    const saved = await appendEvent(s.revision, e)
    apply(s, e, saved.revision, saved.createdAt)
    return { state: await scopeWorkspace(s, p) }
  } catch {
    return { error: 'The update could not be saved. Refresh the queue and try again.' }
  }
}
