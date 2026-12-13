export type DCClass = 'Class A' | 'Class B' | 'Class C'
export const sites = {
  BLR01: { country: 'India', city: 'Bengaluru', center: 'IN-BLR-4100', dcClass: 'Class A' as DCClass },
  MAA02: { country: 'India', city: 'Chennai', center: 'IN-MAA-4200', dcClass: 'Class B' as DCClass },
  SIN01: { country: 'Singapore', city: 'Singapore', center: 'SG-SIN-5100', dcClass: 'Class A' as DCClass },
  NRT01: { country: 'Japan', city: 'Tokyo', center: 'JP-NRT-6100', dcClass: 'Class C' as DCClass },
} as const
export type DC = keyof typeof sites
export const countries = ['India', 'Singapore', 'Japan'] as const
export type Country = typeof countries[number]
export const rates = { USD: 1, INR: 0.012, SGD: 0.75, JPY: 0.0067 } as const
export type Currency = keyof typeof rates
export type Role = 'requester' | 'country' | 'buy' | 'finance'
export type Profile = { role: Role; scope: string }

export const costTypeSummaries = [
  'Power & Utilities',
  'Cooling & Mechanical',
  'IT & Network Infrastructure',
  'Facility Maintenance & Repairs',
  'Physical Security & Access',
  'Compliance, EHS & Fire Safety',
  'Logistics, Spares & Site Ops',
] as const
export type CostTypeSummary = typeof costTypeSummaries[number]

export const costSummaryProfiles: Record<
  CostTypeSummary,
  { dcClass: string; cost: string; account: string; taxonomy: string; baseFY26: number; growthPct: number }
> = {
  'Power & Utilities': {
    dcClass: 'OpEx · Critical Power',
    cost: 'Critical Power & UPS',
    account: '610100 - Critical Power',
    taxonomy: 'DC Facility > Power & UPS',
    baseFY26: 420000,
    growthPct: 12,
  },
  'Cooling & Mechanical': {
    dcClass: 'OpEx · Thermal & HVAC',
    cost: 'Chiller & CRAC Units',
    account: '612000 - Thermal Systems',
    taxonomy: 'DC Facility > Cooling',
    baseFY26: 210000,
    growthPct: 10,
  },
  'IT & Network Infrastructure': {
    dcClass: 'CapEx/OpEx · IT Infra',
    cost: 'Server Rack & Cabling',
    account: '620400 - Rack & Cabling',
    taxonomy: 'IT Infrastructure > Networking',
    baseFY26: 280000,
    growthPct: 15,
  },
  'Facility Maintenance & Repairs': {
    dcClass: 'OpEx · MEP Services',
    cost: 'Preventive MEP Maintenance',
    account: '615000 - Mechanical Services',
    taxonomy: 'DC Facility > HVAC & MEP',
    baseFY26: 195000,
    growthPct: 8,
  },
  'Physical Security & Access': {
    dcClass: 'OpEx · Site Security',
    cost: 'Access & Surveillance',
    account: '630200 - Perimeter Security',
    taxonomy: 'Safety & Security > Perimeter',
    baseFY26: 115000,
    growthPct: 10,
  },
  'Compliance, EHS & Fire Safety': {
    dcClass: 'OpEx · EHS & Safety',
    cost: 'Fire Suppression & Audits',
    account: '640100 - EHS Compliance',
    taxonomy: 'Safety & Security > Fire Protection',
    baseFY26: 95000,
    growthPct: 12,
  },
  'Logistics, Spares & Site Ops': {
    dcClass: 'OpEx · Site Operations',
    cost: 'Critical Spares Inventory',
    account: '650200 - Spares & Tooling',
    taxonomy: 'Operations > Critical Spares',
    baseFY26: 140000,
    growthPct: 8,
  },
}

export type BudgetStatus = 'finance_review' | 'submitted_cfo' | 'finance_approved'
export const budgetStatusName: Record<BudgetStatus, string> = {
  finance_review: 'Finance Review',
  submitted_cfo: 'Submitted for CFO',
  finance_approved: 'Finance Approved',
}

export type Line = {
  code: string
  dc: DC
  summary: string
  cost: string
  account: string
  taxonomy: string
  prior: number
  requested: number
  countryOverride?: number
  allocated: number
  status: BudgetStatus
}

export type PastPOBenchmark = {
  sku: string
  name: string
  pastPONumber: string
  unitPriceUSD: number
  summary: CostTypeSummary
  keywords: string[]
}

export const pastPOCatalog: readonly PastPOBenchmark[] = [
  {
    sku: 'UPS-PDU-24',
    name: 'Rack power distribution units',
    pastPONumber: 'PO-2701037',
    unitPriceUSD: 1500,
    summary: 'Power & Utilities',
    keywords: ['ups', 'pdu', 'battery', 'power', 'distribution'],
  },
  {
    sku: 'GEN-ATS-400',
    name: 'Automatic transfer switch & generator service',
    pastPONumber: 'PO-2609412',
    unitPriceUSD: 4200,
    summary: 'Power & Utilities',
    keywords: ['generator', 'ats', 'transfer', 'fuel', 'substation'],
  },
  {
    sku: 'CHIL-CRAC-08',
    name: 'Precision CRAC cooling coil kit',
    pastPONumber: 'PO-2611204',
    unitPriceUSD: 6200,
    summary: 'Cooling & Mechanical',
    keywords: ['chiller', 'crac', 'cooling', 'hvac', 'thermal', 'liquid'],
  },
  {
    sku: 'OPT-400G-LR',
    name: '400G optical transceivers',
    pastPONumber: 'PO-2608831',
    unitPriceUSD: 9500,
    summary: 'IT & Network Infrastructure',
    keywords: ['optic', 'transceiver', 'fiber', '400g', 'interconnect'],
  },
  {
    sku: 'RACK-42U-PRO',
    name: '42U high-density server rack & cabling',
    pastPONumber: 'PO-2610118',
    unitPriceUSD: 2400,
    summary: 'IT & Network Infrastructure',
    keywords: ['rack', 'server', 'cabinet', 'cabling', 'network', 'switch'],
  },
  {
    sku: 'MEP-HVAC-PM',
    name: 'Preventive MEP & HVAC annual service',
    pastPONumber: 'PO-2607740',
    unitPriceUSD: 3100,
    summary: 'Facility Maintenance & Repairs',
    keywords: ['mep', 'maintenance', 'repair', 'civil', 'preventive', 'service'],
  },
  {
    sku: 'CAM-SEC-IP8',
    name: 'Perimeter IP camera & biometric reader kit',
    pastPONumber: 'PO-2609905',
    unitPriceUSD: 1250,
    summary: 'Physical Security & Access',
    keywords: ['security', 'camera', 'biometric', 'access', 'surveillance', 'perimeter'],
  },
  {
    sku: 'FIRE-FM200-KIT',
    name: 'FM-200 fire suppression & EHS inspection kit',
    pastPONumber: 'PO-2610550',
    unitPriceUSD: 3800,
    summary: 'Compliance, EHS & Fire Safety',
    keywords: ['fire', 'suppression', 'ehs', 'safety', 'audit', 'compliance'],
  },
  {
    sku: 'SPR-KIT-01',
    name: 'Critical spares & site tooling kit',
    pastPONumber: 'PO-2608120',
    unitPriceUSD: 1800,
    summary: 'Logistics, Spares & Site Ops',
    keywords: ['spare', 'inventory', 'tooling', 'logistics', 'warehouse'],
  },
] as const

export const supplierRateCards: Record<string, Record<string, number>> = {
  'Contoso Power Systems': {
    'UPS-PDU-24': 1475,
    'GEN-ATS-400': 4100,
    'CHIL-CRAC-08': 6100,
    'RACK-42U-PRO': 2350,
  },
  'Fabrikam Thermal Corp': {
    'CHIL-CRAC-08': 6200,
    'MEP-HVAC-PM': 3000,
    'FIRE-FM200-KIT': 3750,
  },
  'Northwind Optics': {
    'OPT-400G-LR': 9400,
    'RACK-42U-PRO': 2400,
  },
  'Adatum Security': {
    'CAM-SEC-IP8': 1200,
    'FIRE-FM200-KIT': 3800,
  },
  'Litware MEP': {
    'MEP-HVAC-PM': 3100,
    'SPR-KIT-01': 1750,
  },
}

export const approvedSuppliers = Object.keys(supplierRateCards)

export type POLineItemDraft = {
  id: string
  name: string
  sku: string
  qty: string
  unit: string
  budgetCode: string
  comment: string
}

export type POLineItemEvaluation = {
  totalCurrency: number
  totalUSD: number
  unitUSD: number
  aiRecommendedSummary: CostTypeSummary
  aiRecommendedLine?: Line
  aiReason: string
  supplierCardStatus: 'pass' | 'flagged' | 'no_card'
  supplierCardRefUSD?: number
  supplierCardDeltaPct?: number
  pastPOStatus: 'pass' | 'flagged' | 'blocked'
  pastPORefUSD?: number
  pastPORefId?: string
  pastPODeltaPct?: number
  flags: string[]
}

export type POLineItem = POLineItemDraft & {
  totalUSD: number
  unitUSD: number
  summary: string
  cost: string
  account: string
  aiRecommendedCode?: string
  aiRecommendedSummary: string
  supplierCardStatus: 'pass' | 'flagged' | 'no_card'
  supplierCardRefUSD?: number
  supplierCardDeltaPct?: number
  pastPOStatus: 'pass' | 'flagged' | 'blocked'
  pastPORefUSD?: number
  pastPORefId?: string
  pastPODeltaPct?: number
  flags: string[]
}

export type POStatus = 'exception' | 'finance' | 'ready' | 'held' | 'committed'
export const fields = [
  ['supplier', 'Supplier', 'text'],
  ['requester', 'Requester', 'text'],
  ['approver', 'Approver', 'text'],
  ['sku', 'SKU', 'text'],
  ['description', 'Description', 'text'],
  ['qty', 'Quantity', 'number'],
  ['unit', 'Unit price', 'number'],
  ['start', 'Delivery start', 'date'],
  ['end', 'Delivery end', 'date'],
] as const
export type Draft = Record<(typeof fields)[number][0], string> & { code: string; currency: Currency; quote: string }
export type PO = Draft & {
  id: string
  dc: DC
  region?: string
  fiscalYear?: string
  deliveryMonth?: string
  quoteAmount?: number
  quoteValidity?: string
  amount: number
  status: POStatus
  flags: string[]
  date: string
  notes: string[]
  comments?: string
  items?: POLineItem[]
  poNumber?: string
  system?: string
}
export type Notice = { id: number; message: string; date: string; targets: Role[]; scope?: string }
export type Workspace = {
  lines: Line[]
  pos: PO[]
  submitted: Partial<Record<Country, string>>
  locked: string
  notices: Notice[]
  revision: number
}
export const emptyWorkspace: Workspace = { lines: [], pos: [], submitted: {}, locked: '', notices: [], revision: 0 }
export const statusName: Record<POStatus, string> = {
  exception: 'Buy Desk Exceptions',
  finance: 'Finance Review',
  ready: 'Ready for PO',
  held: 'On Hold',
  committed: 'PO Committed',
}
export const usd = (amount: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount)
export const round = (n: number) => Math.round(n * 100) / 100
export const totalUSD = (qty: string, unit: string, currency: Currency) => round(Number(qty) * Number(unit) * rates[currency])
export const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const checks = ['DNP Check', 'PO Rate Check', 'Supplier Rate Card Check', 'Budget Overrun Flag']
export const metrics = (lines: Line[], pos: PO[]) => {
  const codes = new Set(lines.map((l) => l.code))
  const mappedAmount = (p: PO) => {
    if (p.items?.length) {
      return p.items.filter((it) => codes.has(it.budgetCode)).reduce((sum, it) => sum + it.totalUSD, 0)
    }
    return codes.has(p.code) ? p.amount : 0
  }
  const prior = lines.reduce((a, l) => a + l.prior, 0)
  const requested = lines.reduce((a, l) => a + l.requested, 0)
  const allocated = lines.reduce((a, l) => a + l.allocated, 0)
  const committed = round(pos.filter((p) => p.status === 'committed').reduce((a, p) => a + mappedAmount(p), 0))
  const inFlight = round(pos.filter((p) => p.status !== 'committed' && p.status !== 'held').reduce((a, p) => a + mappedAmount(p), 0))
  return { prior, requested, allocated, committed, inFlight, available: round(allocated - committed - inFlight) }
}

export function recommendFinanceMapping(
  name: string,
  sku: string,
  dcLines: Line[],
): { summary: CostTypeSummary; line?: Line; reason: string } {
  const haystack = `${name} ${sku}`.toLowerCase()
  const skuMatch = pastPOCatalog.find((b) => b.sku.toLowerCase() === sku.trim().toLowerCase())
  if (skuMatch) {
    const matchedLine = dcLines.find((l) => l.summary === skuMatch.summary) ?? dcLines[0]
    return {
      summary: skuMatch.summary,
      line: matchedLine,
      reason: `Matched SKU ${skuMatch.sku} to ${skuMatch.summary}`,
    }
  }
  for (const bench of pastPOCatalog) {
    if (bench.keywords.some((kw) => haystack.includes(kw))) {
      const matchedLine = dcLines.find((l) => l.summary === bench.summary) ?? dcLines[0]
      return {
        summary: bench.summary,
        line: matchedLine,
        reason: `Keyword match → ${bench.summary}`,
      }
    }
  }
  const fallback = dcLines[0]
  return {
    summary: (fallback?.summary as CostTypeSummary) ?? 'Power & Utilities',
    line: fallback,
    reason: 'Default site mapping (verify category)',
  }
}

function findPastPOMatch(
  name: string,
  sku: string,
  historicalPOs: PO[],
): { unitPriceUSD: number; refId: string } | null {
  const cleanSku = sku.trim().toLowerCase()
  const cleanName = name.trim().toLowerCase()
  for (const po of historicalPOs) {
    if (po.items?.length) {
      for (const item of po.items) {
        if ((cleanSku && item.sku.trim().toLowerCase() === cleanSku) || (cleanName && item.name.trim().toLowerCase() === cleanName)) {
          return { unitPriceUSD: item.unitUSD, refId: po.poNumber ?? po.id }
        }
      }
    } else if (
      (cleanSku && po.sku.trim().toLowerCase() === cleanSku) ||
      (cleanName && po.description.trim().toLowerCase() === cleanName)
    ) {
      const u = round(Number(po.unit) * rates[po.currency])
      if (u > 0) return { unitPriceUSD: u, refId: po.poNumber ?? po.id }
    }
  }
  const catalogMatch = pastPOCatalog.find(
    (b) =>
      (cleanSku && b.sku.toLowerCase() === cleanSku) ||
      (cleanName && (b.name.toLowerCase() === cleanName || (cleanName.length >= 4 && b.name.toLowerCase().includes(cleanName)))),
  )
  if (catalogMatch) {
    return { unitPriceUSD: catalogMatch.unitPriceUSD, refId: catalogMatch.pastPONumber }
  }
  return null
}

function findSupplierCardPrice(supplier: string, sku: string): number | null {
  const normalizedSupplier = supplier.trim().toLowerCase()
  const cardEntry = Object.entries(supplierRateCards).find(([sup]) => sup.toLowerCase() === normalizedSupplier)
  if (!cardEntry) return null
  const cleanSku = sku.trim().toLowerCase()
  const skuEntry = Object.entries(cardEntry[1]).find(([k]) => k.toLowerCase() === cleanSku)
  return skuEntry ? skuEntry[1] : null
}

export function evaluateLineItem(
  item: POLineItemDraft,
  supplier: string,
  currency: Currency,
  dcLines: Line[],
  historicalPOs: PO[],
): POLineItemEvaluation {
  const qtyNum = Number(item.qty)
  const unitNum = Number(item.unit)
  const totalCurrency = Number.isFinite(qtyNum) && Number.isFinite(unitNum) ? round(qtyNum * unitNum) : 0
  const unitUSD = Number.isFinite(unitNum) && unitNum > 0 ? round(unitNum * rates[currency]) : 0
  const totalItemUSD = Number.isFinite(qtyNum) && qtyNum > 0 && unitUSD > 0 ? round(qtyNum * unitNum * rates[currency]) : 0

  const ai = recommendFinanceMapping(item.name, item.sku, dcLines)

  const cardRef = findSupplierCardPrice(supplier, item.sku)
  let supplierCardStatus: POLineItemEvaluation['supplierCardStatus'] = 'no_card'
  let supplierCardDeltaPct: number | undefined
  if (cardRef !== null && unitUSD > 0) {
    supplierCardDeltaPct = round(((unitUSD - cardRef) / cardRef) * 100)
    supplierCardStatus = unitUSD <= cardRef * 1.1 + 1e-9 ? 'pass' : 'flagged'
  }

  const pastMatch = findPastPOMatch(item.name, item.sku, historicalPOs)
  let pastPOStatus: POLineItemEvaluation['pastPOStatus'] = 'blocked'
  let pastPODeltaPct: number | undefined
  if (pastMatch && unitUSD > 0) {
    pastPODeltaPct = round(((unitUSD - pastMatch.unitPriceUSD) / pastMatch.unitPriceUSD) * 100)
    pastPOStatus = unitUSD <= pastMatch.unitPriceUSD * 1.1 + 1e-9 ? 'pass' : 'flagged'
  } else if (pastMatch) {
    pastPOStatus = 'pass'
  }

  const flags: string[] = []
  if (supplierCardStatus === 'flagged') {
    flags.push(`Supplier Rate Card Check (>110% of ${usd(cardRef ?? 0)})`)
  } else if (supplierCardStatus === 'no_card' && supplier.trim()) {
    flags.push('Supplier Rate Card Check (Uncontracted)')
  }
  if (pastPOStatus === 'flagged') {
    flags.push(`Past PO Pricing Check (>110% of ${usd(pastMatch?.unitPriceUSD ?? 0)})`)
  }
  if (unitUSD > 10000) {
    flags.push('PO Rate Check')
  }

  return {
    totalCurrency,
    totalUSD: totalItemUSD,
    unitUSD,
    aiRecommendedSummary: ai.summary,
    aiRecommendedLine: ai.line,
    aiReason: ai.reason,
    supplierCardStatus,
    supplierCardRefUSD: cardRef ?? undefined,
    supplierCardDeltaPct,
    pastPOStatus,
    pastPORefUSD: pastMatch?.unitPriceUSD,
    pastPORefId: pastMatch?.refId,
    pastPODeltaPct,
    flags,
  }
}

export function flagsFor(draft: Draft, available: number) {
  return checks.filter((_, i) =>
    [
      /dnp|restricted|hold\b/i.test(draft.supplier),
      Number(draft.unit) * rates[draft.currency] > 10000,
      !!draft.supplier.trim() && !/Contoso|Fabrikam|Northwind|Adatum|Litware/i.test(draft.supplier),
      totalUSD(draft.qty, draft.unit, draft.currency) > available && Number(draft.qty) > 0 && Number(draft.unit) > 0,
    ][i],
  )
}
export const validDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s
export function issue(d: Draft) {
  if (fields.some(([key]) => !d[key]?.trim()) || !d.code) return 'Complete all required fields.'
  if (
    !Number.isInteger(Number(d.qty)) ||
    Number(d.qty) < 1 ||
    !Number.isFinite(Number(d.unit)) ||
    Number(d.unit) <= 0 ||
    totalUSD(d.qty, d.unit, d.currency) <= 0 ||
    totalUSD(d.qty, d.unit, d.currency) > 1e9
  )
    return 'Enter a whole quantity and valid positive unit price.'
  if (!validDate(d.start) || !validDate(d.end) || d.end < d.start) return 'Enter a valid delivery window.'
  return ''
}
