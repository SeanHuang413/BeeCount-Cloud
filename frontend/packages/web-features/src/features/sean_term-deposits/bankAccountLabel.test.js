import { expect, it } from 'vitest'
import { bankAccountLabel } from './bankAccountLabel'

it('deduplicates matching bank labels without dropping account identifiers', () => {
  expect(bankAccountLabel({ bank_name: '招商银行储蓄卡 ', account_name: '招商银行储蓄卡' })).toBe('招商银行储蓄卡')
  expect(bankAccountLabel({ bank_name: '招商银行', account_name: '招商银行储蓄卡 2511' })).toBe('招商银行 · 招商银行储蓄卡 2511')
  expect(bankAccountLabel({ bank_name: '', account_name: '储蓄卡' })).toBe('储蓄卡')
})
