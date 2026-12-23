import type { SeanTermDeposit } from '@beecount/api-client'

export function bankAccountLabel(row: Pick<SeanTermDeposit, 'bank_name' | 'account_name'>) {
  const bank = row.bank_name?.trim()
  const account = row.account_name?.trim()
  return bank && account && bank !== account ? bank + ' · ' + account : account || bank || '未设置账户'
}
