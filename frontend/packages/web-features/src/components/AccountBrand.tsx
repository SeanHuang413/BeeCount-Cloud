import { useState, type ReactNode } from 'react'
import { accountBrand, type BrandAccount } from '../lib/accountBrand'

export function AccountBrand({ account, size = 16, children }: {
  account: BrandAccount; size?: number; children?: ReactNode
}) {
  const file = accountBrand(account)
  const [failed, setFailed] = useState('')
  if (!file || failed === file) return <>{children}</>
  return <img src={`/icons/institutions/${file}`} alt="" draggable={false}
    width={size} height={size} onError={() => setFailed(file)}
    className={`inline-block shrink-0 rounded-[22%] bg-white object-contain align-middle ${children ? '' : 'mr-1'}`} />
}

export function BrandedAccountName({ name }: { name?: string | null }) {
  return <><AccountBrand account={{ name }} />{name || '-'}</>
}
