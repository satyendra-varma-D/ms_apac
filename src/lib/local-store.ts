import fs from 'fs'
import os from 'os'
import path from 'path'
import type { Country, Line, PO } from './bizops'

export type BizOpsEventKind =
  | 'initialize'
  | 'add_budget'
  | 'country_budget'
  | 'submit_cfo'
  | 'approve_budget'
  | 'raise'
  | 'forward'
  | 'approve'
  | 'hold'
  | 'commit'
  | 'submit'
  | 'baseline'

export type BizOpsEventPayload =
  | { kind: 'initialize'; payload: { pos: PO[] } }
  | { kind: 'add_budget'; payload: { line?: Line; lines?: Line[] } }
  | { kind: 'country_budget'; payload: { country: Country; overrides: Record<string, number> } }
  | { kind: 'submit_cfo'; payload: { code: string } }
  | { kind: 'approve_budget'; payload: { code: string; allocated: number } }
  | { kind: 'raise'; payload: { po: PO } }
  | { kind: 'forward' | 'approve' | 'hold' | 'commit'; payload: { id: string; note: string; poNumber?: string; system?: string } }
  | { kind: 'submit'; payload: { country: Country } }
  | { kind: 'baseline'; payload: { amounts: Record<string, number> } }

export type StoredEvent = BizOpsEventPayload & {
  revision: number
  createdAt: string
}

type PersistedStore = {
  version: number
  lines: Line[]
  events: StoredEvent[]
}

const STORE_VERSION = 2
const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'bizops-data')
  : path.join(process.cwd(), '.bizops-data')
const STORE_FILE = path.join(DATA_DIR, 'simulation.json')

const STARTER_LINES: Line[] = [
  {
    code: 'BLR01-PWR-6101',
    dc: 'BLR01',
    summary: 'Power & Utilities',
    cost: 'Critical Power & UPS',
    account: '610100 - Critical Power',
    taxonomy: 'DC Facility > Power & UPS',
    prior: 420000,
    requested: 480000,
    allocated: 450000,
    status: 'finance_approved',
  },
  {
    code: 'BLR01-CLG-6120',
    dc: 'BLR01',
    summary: 'Cooling & Mechanical',
    cost: 'Chiller & CRAC Units',
    account: '612000 - Thermal Systems',
    taxonomy: 'DC Facility > Cooling',
    prior: 210000,
    requested: 245000,
    allocated: 230000,
    status: 'finance_approved',
  },
  {
    code: 'BLR01-IT-6204',
    dc: 'BLR01',
    summary: 'IT & Network Infrastructure',
    cost: 'Server Rack & Cabling',
    account: '620400 - Rack & Cabling',
    taxonomy: 'IT Infrastructure > Networking',
    prior: 280000,
    requested: 340000,
    allocated: 0,
    status: 'submitted_cfo',
  },
  {
    code: 'BLR01-SEC-6302',
    dc: 'BLR01',
    summary: 'Physical Security & Access',
    cost: 'Access & Surveillance',
    account: '630200 - Perimeter Security',
    taxonomy: 'Safety & Security > Perimeter',
    prior: 115000,
    requested: 135000,
    allocated: 0,
    status: 'finance_review',
  },
  {
    code: 'MAA02-PWR-6101',
    dc: 'MAA02',
    summary: 'Power & Utilities',
    cost: 'Substation & Backup Fuel',
    account: '610100 - Critical Power',
    taxonomy: 'DC Facility > Power Grid',
    prior: 360000,
    requested: 410000,
    allocated: 385000,
    status: 'finance_approved',
  },
  {
    code: 'MAA02-MNT-6150',
    dc: 'MAA02',
    summary: 'Facility Maintenance & Repairs',
    cost: 'Preventive MEP Maintenance',
    account: '615000 - Mechanical Services',
    taxonomy: 'DC Facility > HVAC & MEP',
    prior: 195000,
    requested: 220000,
    allocated: 205000,
    status: 'finance_approved',
  },
  {
    code: 'MAA02-EHS-6401',
    dc: 'MAA02',
    summary: 'Compliance, EHS & Fire Safety',
    cost: 'Fire Suppression & Audits',
    account: '640100 - EHS Compliance',
    taxonomy: 'Safety & Security > Fire Protection',
    prior: 95000,
    requested: 120000,
    allocated: 0,
    status: 'finance_review',
  },
  {
    code: 'SIN01-CLG-6120',
    dc: 'SIN01',
    summary: 'Cooling & Mechanical',
    cost: 'High-Density Liquid Cooling',
    account: '612000 - Thermal Systems',
    taxonomy: 'DC Facility > High-Density Cooling',
    prior: 510000,
    requested: 590000,
    allocated: 550000,
    status: 'finance_approved',
  },
  {
    code: 'SIN01-IT-6208',
    dc: 'SIN01',
    summary: 'IT & Network Infrastructure',
    cost: 'Optical & Interconnect',
    account: '620800 - Fiber Transit',
    taxonomy: 'IT Infrastructure > Core Network',
    prior: 330000,
    requested: 375000,
    allocated: 350000,
    status: 'finance_approved',
  },
  {
    code: 'SIN01-LOG-6502',
    dc: 'SIN01',
    summary: 'Logistics, Spares & Site Ops',
    cost: 'Critical Spares Inventory',
    account: '650200 - Spares & Tooling',
    taxonomy: 'Operations > Critical Spares',
    prior: 140000,
    requested: 165000,
    allocated: 0,
    status: 'submitted_cfo',
  },
  {
    code: 'NRT01-PWR-6101',
    dc: 'NRT01',
    summary: 'Power & Utilities',
    cost: 'Seismic UPS & Power',
    account: '610100 - Critical Power',
    taxonomy: 'DC Facility > Seismic & UPS',
    prior: 470000,
    requested: 540000,
    allocated: 505000,
    status: 'finance_approved',
  },
  {
    code: 'NRT01-MNT-6150',
    dc: 'NRT01',
    summary: 'Facility Maintenance & Repairs',
    cost: 'Structural & Civil Upkeep',
    account: '615000 - Facility Services',
    taxonomy: 'DC Facility > Building Envelope',
    prior: 180000,
    requested: 205000,
    allocated: 190000,
    status: 'finance_approved',
  },
]

function createStarterEvents(): StoredEvent[] {
  const now = new Date().toISOString()
  return [
    {
      revision: 1,
      createdAt: now,
      kind: 'initialize',
      payload: {
        pos: [
          {
            id: 'REQ-01037',
            dc: 'BLR01',
            code: 'BLR01-PWR-6101',
            currency: 'USD',
            quote: 'contoso-ups-q3.pdf',
            supplier: 'Contoso Power Systems',
            requester: 'Aarav Mehta',
            approver: 'Site Operations Manager',
            sku: 'UPS-PDU-24',
            description: 'Modular UPS battery cabinets',
            qty: '16',
            unit: '1500',
            start: '2027-01-15',
            end: '2027-02-10',
            amount: 24000,
            status: 'committed',
            flags: [],
            date: now,
            notes: ['SAP Ariba: simulated PO PO-2701037 created.'],
            poNumber: 'PO-2701037',
            system: 'SAP Ariba',
          },
          {
            id: 'REQ-01038',
            dc: 'SIN01',
            code: 'SIN01-IT-6208',
            currency: 'USD',
            quote: 'horizon-optics-quote.pdf',
            supplier: 'Pacific Horizon Optics',
            requester: 'Wei Lin Tan',
            approver: 'APAC Network Director',
            sku: 'OPT-400G-LR',
            description: '400G optical transceivers',
            qty: '4',
            unit: '10625',
            start: '2027-02-01',
            end: '2027-02-20',
            amount: 42500,
            status: 'exception',
            flags: ['PO Rate Check', 'Supplier Rate Card Check'],
            date: now,
            notes: [],
          },
          {
            id: 'REQ-01039',
            dc: 'NRT01',
            code: 'NRT01-PWR-6101',
            currency: 'USD',
            quote: 'fabrikam-chiller.pdf',
            supplier: 'Fabrikam Thermal Corp',
            requester: 'Kenji Sato',
            approver: 'Tokyo Site Lead',
            sku: 'CHIL-CRAC-08',
            description: 'Precision CRAC cooling coil kit',
            qty: '3',
            unit: '6200',
            start: '2027-01-20',
            end: '2027-02-15',
            amount: 18600,
            status: 'finance',
            flags: [],
            date: now,
            notes: [],
          },
        ],
      },
    },
  ]
}

let writeChain: Promise<unknown> = Promise.resolve()

function writeStore(store: PersistedStore) {
  const tempFile = `${STORE_FILE}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tempFile, JSON.stringify(store, null, 2), 'utf8')
  fs.renameSync(tempFile, STORE_FILE)
}

function ensureStoreFile(): PersistedStore {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  if (!fs.existsSync(STORE_FILE)) {
    const initial: PersistedStore = {
      version: STORE_VERSION,
      lines: STARTER_LINES,
      events: createStarterEvents(),
    }
    writeStore(initial)
    return initial
  }
  const raw = fs.readFileSync(STORE_FILE, 'utf8')
  const parsed = JSON.parse(raw) as Partial<PersistedStore>
  if (!parsed.version || parsed.version < STORE_VERSION) {
    if ((parsed.events?.length ?? 0) <= 1) {
      const upgraded: PersistedStore = {
        version: STORE_VERSION,
        lines: STARTER_LINES,
        events: createStarterEvents(),
      }
      writeStore(upgraded)
      return upgraded
    }
    const migrated: PersistedStore = {
      version: STORE_VERSION,
      lines: (parsed.lines ?? STARTER_LINES).map((l) => ({
        ...l,
        status: l.status ?? (l.allocated > 0 ? 'finance_approved' : 'finance_review'),
      })),
      events: parsed.events ?? createStarterEvents(),
    }
    writeStore(migrated)
    return migrated
  }
  return parsed as PersistedStore
}

export function readStore(): PersistedStore {
  return ensureStoreFile()
}

export function appendEvent(expectedRevision: number, event: BizOpsEventPayload): Promise<StoredEvent> {
  const next = writeChain.then(() => {
    const current = ensureStoreFile()
    const latestRevision = current.events.at(-1)?.revision ?? 0
    if (latestRevision !== expectedRevision) {
      throw new Error('Concurrent modification detected')
    }
    const saved: StoredEvent = {
      ...event,
      revision: latestRevision + 1,
      createdAt: new Date().toISOString(),
    }
    const updated: PersistedStore = {
      version: STORE_VERSION,
      lines: current.lines,
      events: [...current.events, saved],
    }
    writeStore(updated)
    return saved
  })
  writeChain = next.catch(() => undefined)
  return next
}
