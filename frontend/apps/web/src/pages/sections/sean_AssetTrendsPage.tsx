import { Navigate } from 'react-router-dom'

// Keep bookmarks for the former standalone page working.
export function SeanAssetTrendsPage() {
  return <Navigate to="/app/sean-dashboard" replace />
}
