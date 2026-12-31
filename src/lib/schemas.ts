import { z } from "zod"

export const dateRangePresetSchema = z.enum(["today", "yesterday", "7d", "30d", "90d", "365d", "custom"])
export const granularitySchema = z.enum(["day", "week", "month"])
export const exportDatasetSchema = z.enum(["overview", "orders", "coupons"])

export const analyticsQuerySchema = z.object({
  preset: dateRangePresetSchema.optional(),
  from: z.string().trim().max(40).optional(),
  to: z.string().trim().max(40).optional(),
  granularity: granularitySchema.optional(),
  coupon_code: z.string().trim().max(100).optional(),
  currency_code: z.string().trim().max(10).optional(),
  seller_id: z.string().trim().max(120).optional(),
})

export const analyticsExportBodySchema = analyticsQuerySchema.extend({
  dataset: exportDatasetSchema.optional(),
})

export type ParsedAnalyticsQuery = z.infer<typeof analyticsQuerySchema>
export type ParsedAnalyticsExportBody = z.infer<typeof analyticsExportBodySchema>
