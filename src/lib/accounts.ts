import type { Profile, Role } from './bizops'

export type UserAccount = {
  id: string
  email: string
  password: string
  name: string
  title: string
  role: Role
  scope: string
}

export type PublicUser = Omit<UserAccount, 'password'> & {
  profile: Profile
}

export const USER_ACCOUNTS: readonly UserAccount[] = [
  {
    id: 'usr-blr01',
    email: 'blr01.requester@bizops.local',
    password: 'BizOps@BLR01',
    name: 'Aarav Mehta',
    title: 'DC Requester · Bengaluru',
    role: 'requester',
    scope: 'BLR01',
  },
  {
    id: 'usr-maa02',
    email: 'maa02.requester@bizops.local',
    password: 'BizOps@MAA02',
    name: 'Divya Krishnan',
    title: 'DC Requester · Chennai',
    role: 'requester',
    scope: 'MAA02',
  },
  {
    id: 'usr-sin01',
    email: 'sin01.requester@bizops.local',
    password: 'BizOps@SIN01',
    name: 'Wei Lin Tan',
    title: 'DC Requester · Singapore',
    role: 'requester',
    scope: 'SIN01',
  },
  {
    id: 'usr-nrt01',
    email: 'nrt01.requester@bizops.local',
    password: 'BizOps@NRT01',
    name: 'Kenji Sato',
    title: 'DC Requester · Tokyo',
    role: 'requester',
    scope: 'NRT01',
  },
  {
    id: 'usr-india',
    email: 'india.lead@bizops.local',
    password: 'BizOps@India',
    name: 'Rohan Sharma',
    title: 'Country Budget Lead · India',
    role: 'country',
    scope: 'India',
  },
  {
    id: 'usr-singapore',
    email: 'singapore.lead@bizops.local',
    password: 'BizOps@SG',
    name: 'Mei Chen',
    title: 'Country Budget Lead · Singapore',
    role: 'country',
    scope: 'Singapore',
  },
  {
    id: 'usr-japan',
    email: 'japan.lead@bizops.local',
    password: 'BizOps@JP',
    name: 'Yuki Takahashi',
    title: 'Country Budget Lead · Japan',
    role: 'country',
    scope: 'Japan',
  },
  {
    id: 'usr-buydesk',
    email: 'buydesk@bizops.local',
    password: 'BizOps@BuyDesk',
    name: 'Priya Nair',
    title: 'Buy Desk Team · APAC',
    role: 'buy',
    scope: 'APAC',
  },
  {
    id: 'usr-finance',
    email: 'finance@bizops.local',
    password: 'BizOps@Finance',
    name: 'Vikram Patel',
    title: 'Finance Team · APAC',
    role: 'finance',
    scope: 'APAC',
  },
] as const

export function toPublicUser(account: UserAccount): PublicUser {
  const { password: _password, ...rest } = account
  return {
    ...rest,
    profile: { role: account.role, scope: account.scope },
  }
}
