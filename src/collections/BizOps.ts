import type { Access, CollectionConfig } from 'payload'

// These records are exclusively synthetic. Only our validated simulation
// functions can use the local application interface; REST/GraphQL cannot.
const simulator: Access = ({ req }) => req.context?.bizOpsSimulation === true
const deny: Access = () => false

export const BudgetLines: CollectionConfig = {
  slug: 'budget-lines',
  admin: { group: 'BizOps Simulation', useAsTitle: 'code' },
  access: { read: simulator, create: deny, update: deny, delete: deny },
  fields: [
    { name: 'code', type: 'text', required: true, unique: true },
    { name: 'dc', type: 'select', options: ['BLR01', 'MAA02', 'SIN01', 'NRT01'], required: true },
    { name: 'summary', type: 'text', required: true },
    { name: 'cost', type: 'text', required: true },
    { name: 'account', type: 'text', required: true },
    { name: 'taxonomy', type: 'text', required: true },
    { name: 'prior', type: 'number', required: true, min: 0 },
    { name: 'requested', type: 'number', required: true, min: 0 },
    { name: 'allocated', type: 'number', required: true, min: 0 },
  ],
}

export const BizOpsEvents: CollectionConfig = {
  slug: 'bizops-events',
  admin: { group: 'BizOps Simulation', useAsTitle: 'kind' },
  access: { read: simulator, create: simulator, update: deny, delete: deny },
  fields: [
    { name: 'revision', type: 'number', required: true, unique: true, min: 1 },
    { name: 'kind', type: 'select', required: true, options: ['initialize', 'raise', 'forward', 'approve', 'hold', 'commit', 'submit', 'baseline'] },
    { name: 'payload', type: 'json', required: true },
  ],
}
