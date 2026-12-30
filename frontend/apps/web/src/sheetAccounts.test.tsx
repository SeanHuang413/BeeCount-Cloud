import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { BalanceSheet } from '@beecount/api-client'
import { SheetAccounts, sheetParts } from '../../../packages/web-features/src/features/sean_balance-sheets/SheetAccounts'

const account = { id: 'a', name: '工资卡', bank_name: '工商银行', card_last_four: '1234', account_type: 'bank_card',
  currency: 'CNY', balance: 1000, principal: 300, rate: 1 }
const row: BalanceSheet = { month: '2026-01', timezone: 'UTC', archived_at: null, observed_at: '', currency: 'CNY',
  warnings: [], values: null, accounts: [account] }

describe('月报账户分组', () => {
  it('复用品牌图标，定期本金分列且整户环比只显示一次', () => {
    expect(sheetParts(row).map(p => p.amount)).toEqual([300, 700])
    const html = renderToStaticMarkup(<SheetAccounts row={row} before={row} />)
    expect(html).toContain('/icons/institutions/icbc.svg')
    expect(html).toContain('工资卡 · 1234')
    expect(html.match(/整户环比/g)).toHaveLength(1)
  })
  it('区分负债、溢缴和独立定期', () => {
    const accounts = [['credit_card', -200], ['loan', 100], ['deposit', 500]] as const
    const parts = sheetParts({ ...row, accounts: accounts.map(([account_type, balance]) =>
      ({ ...account, account_type, balance, principal: null })) })
    expect(parts.map(p => p.group)).toEqual(['debt', 'other', 'term'])
  })
})
