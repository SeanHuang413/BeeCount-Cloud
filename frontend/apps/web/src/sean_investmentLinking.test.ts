import { beforeEach, expect, it, vi } from 'vitest'
import { linkInvestmentAccount, type InvestmentData } from '@beecount/api-client'
import { linkSoleAccount, unlinkedAccounts } from '../../../packages/web-features/src/features/sean_investment/accountLinking'

vi.mock('@beecount/api-client', () => ({ linkInvestmentAccount: vi.fn() }))
const link = vi.mocked(linkInvestmentAccount)
beforeEach(() => { link.mockReset() })

function workspace(ids: string[], linked: string[] = []) {
  return {
    sources: ids.map(id => ({ id, name: id, currency: 'CNY' })),
    accounts: linked.map(account_id => ({ account_id })) as InvestmentData['accounts'],
  }
}

it('links the sole source once across concurrent loads and skips it after refresh', async () => {
  link.mockResolvedValue({ account_id: 'a' } as InvestmentData['accounts'][number])
  const data = workspace(['a'])
  await Promise.all([linkSoleAccount('token', data), linkSoleAccount('token', data)])
  expect(linkSoleAccount('token', workspace(['a'], ['a']))).toBeNull()
  expect(link).toHaveBeenCalledTimes(1)
  expect(link).toHaveBeenCalledWith('token', 'a', expect.any(String))
})

it('requires manual selection even when only one of multiple accounts remains', () => {
  for (const data of [workspace([]), workspace(['a', 'b']), workspace(['a', 'b'], ['a']), workspace(['a', 'b'], ['a', 'b'])]) {
    expect(linkSoleAccount('token', data)).toBeNull()
  }
  expect(unlinkedAccounts(workspace(['a', 'b'], ['a'])).map(row => row.id)).toEqual(['b'])
  expect(unlinkedAccounts(workspace(['a', 'b'], ['a', 'b']))).toEqual([])
  expect(link).not.toHaveBeenCalled()
})

it('allows a retry after failure', async () => {
  link.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ account_id: 'a' } as InvestmentData['accounts'][number])
  await expect(linkSoleAccount('token', workspace(['a']))).rejects.toThrow('offline')
  await linkSoleAccount('token', workspace(['a']))
  expect(link).toHaveBeenCalledTimes(2)
})
