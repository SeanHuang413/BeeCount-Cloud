import { describe, expect, it } from 'vitest'
import { accountBrand } from '../../../packages/web-features/src/lib/accountBrand'

describe('account brands', () => {
  it('prefers issuer metadata and keeps institutions separate', () => {
    expect(accountBrand({ bank_name: '建设银行', name: '工行', account_type: 'bank_card' })).toBe('ccb.svg')
    expect(accountBrand({ name: '平安', account_type: 'insurance' })).toBe('pingan.png')
    expect(accountBrand({ name: '平安', account_type: 'bank_card' })).toBe('pab.png')
    expect(accountBrand({ name: '广发信用卡 1234', account_type: 'credit_card' })).toBe('gdb.svg')
    expect(accountBrand({ name: '广发证券', account_type: 'investment' })).toBe('gf2.png')
    expect(accountBrand({ name: 'ＣＭＢＣ 1234' })).toBe('cmbc.svg')
  })
  it('recognizes wallets and leaves unknown accounts unchanged', () => {
    expect(accountBrand({ name: '零钱通' })).toBe('wechat.png')
    expect(accountBrand({ account_type: 'alipay' })).toBe('alipay.png')
    expect(accountBrand({ name: '中银证券' })).toBeUndefined()
    expect(accountBrand({ name: '平安' })).toBeUndefined()
    expect(accountBrand({ name: 'OTHERABC' })).toBeUndefined()
    expect(accountBrand({ name: '备用卡', account_type: 'bank_card' })).toBeUndefined()
  })
})
