import { useState } from 'react'
import { BenefitsPanel } from '@beecount/web-features'
import { useAuth } from '../../context/AuthContext'
import { useSeanRefresh } from '@beecount/web-features'

export function SeanBenefitsPage() {
  const { token, sessionUserId } = useAuth()
  const [version, bump] = useState(0)
  useSeanRefresh(() => bump(n => n + 1))
  return <BenefitsPanel key={sessionUserId} token={token} version={version} />
}
