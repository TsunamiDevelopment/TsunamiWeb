export const CHRISTMAS_SALE = {
  staticWebsiteDiscountPercent: 40,
  customWebsiteDiscountPercent: 20,
  endsAt: new Date("2026-12-31T23:59:59-08:00"),
  endDateLabel: "December 31, 2026",
} as const

export function isChristmasSaleActive(now = new Date()) {
  return now.getTime() <= CHRISTMAS_SALE.endsAt.getTime()
}

export type ChristmasSaleWebsiteType = "static" | "custom" | "other"

export function getChristmasSaleDiscountPercent(type: ChristmasSaleWebsiteType, now = new Date()) {
  if (!isChristmasSaleActive(now)) return 0
  if (type === "static") return CHRISTMAS_SALE.staticWebsiteDiscountPercent
  if (type === "custom") return CHRISTMAS_SALE.customWebsiteDiscountPercent
  return 0
}

export function calculateChristmasSalePrice(basePrice: number, type: ChristmasSaleWebsiteType, now = new Date()) {
  const discountPercent = getChristmasSaleDiscountPercent(type, now)
  const discountAmount = Math.round(basePrice * (discountPercent / 100) * 100) / 100

  return {
    originalPrice: basePrice,
    discountPercent,
    discountAmount,
    salePrice: Math.round((basePrice - discountAmount) * 100) / 100,
  }
}
