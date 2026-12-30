// 账户类型 → 品牌 SVG 图标路径。SVG 已从 BeeCount (mobile) `assets/icons/*.svg`
// 拷到 `web/public/icons/account/`，公共资源目录直接通过 URL 访问即可（不用
// 打包到 bundle）。`other` 回退到 `other_account.svg`，其它直接同名。
export const ACCOUNT_TYPE_ICON_URL: Record<string, string> = {
  cash: '/icons/account/cash.svg',
  bank_card: '/icons/account/bank_card.svg',
  alipay: '/icons/account/alipay.svg',
  wechat: '/icons/account/wechat.svg',
  other: '/icons/account/other_account.svg',
  credit_card: '/icons/account/credit_card.svg',
  loan: '/icons/account/loan.svg',
  investment: '/icons/account/investment.svg',
  deposit: '/icons/account/deposit.svg',
  social_fund: '/icons/account/social_fund.svg',
  insurance: '/icons/account/insurance.svg',
  real_estate: '/icons/account/real_estate.svg',
  vehicle: '/icons/account/vehicle.svg',
  receivable: '/icons/account/receivable.svg',
}

export function TypeIcon({ type, size = 28 }: { type: string; size?: number }) {
  const src = ACCOUNT_TYPE_ICON_URL[type] || ACCOUNT_TYPE_ICON_URL.other
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className="block select-none"
      draggable={false}
    />
  )
}
