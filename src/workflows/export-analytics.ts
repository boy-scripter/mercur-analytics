import { Modules } from "@medusajs/framework/utils"
import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { buildAnalyticsCsv, computeAnalytics } from "../lib/analytics-query"
import type { AnalyticsExportEventPayload } from "../lib/export-events"

interface CsvFileResult {
  readonly fileId: string
  readonly filename: string
  readonly url: string
  readonly rowCount: number
}

const generateAndUploadCsvStep = createStep(
  "analytics-generate-and-upload-csv",
  async (input: AnalyticsExportEventPayload, { container }) => {
    const computation = await computeAnalytics(container, input.filters, {
      includeSellers: false,
      forcedSellerId: input.forced_seller_id,
    })

    const { filename, content, rowCount } = buildAnalyticsCsv(computation, input.dataset)
    const fileModule = container.resolve(Modules.FILE)

    const uploaded = await fileModule.createFiles({
      filename,
      mimeType: "text/csv",
      content: Buffer.from(content, "utf-8").toString("base64"),
      access: "public",
    })

    const result: CsvFileResult = {
      fileId: uploaded.id,
      filename,
      url: uploaded.url,
      rowCount,
    }

    return new StepResponse(result, uploaded.id)
  },
  async (fileId, { container }) => {
    if (!fileId) {
      return
    }
    try {
      const fileModule = container.resolve(Modules.FILE)
      await fileModule.deleteFiles(fileId)
    } catch {
      // Best-effort cleanup during workflow rollback.
    }
  }
)

const notifyExportReadyStep = createStep(
  "analytics-notify-export-ready",
  async (
    input: { readonly event: AnalyticsExportEventPayload; readonly file: CsvFileResult },
    { container }
  ) => {
    const notificationModule = container.resolve(Modules.NOTIFICATION)
    const datasetLabel =
      input.event.dataset === "orders"
        ? "Orders"
        : input.event.dataset === "coupons"
          ? "Coupon Performance"
          : "Analytics Overview"

    await notificationModule.createNotifications({
      to: input.event.requested_by ?? input.event.forced_seller_id ?? "",
      channel: "feed",
      template: input.event.scope === "vendor" ? "vendor-analytics-export" : "admin-ui",
      data: {
        title: `${datasetLabel} CSV export is ready`,
        description: `${input.file.rowCount} rows exported to ${input.file.filename}.`,
        export_id: input.event.export_id,
        scope: input.event.scope,
        seller_id: input.event.forced_seller_id ?? null,
        row_count: input.file.rowCount,
        file: {
          id: input.file.fileId,
          filename: input.file.filename,
          url: input.file.url,
          mimeType: "text/csv",
        },
      },
    })

    return new StepResponse(input.file)
  }
)

export const exportAnalyticsWorkflow = createWorkflow(
  "export-analytics-csv",
  (input: AnalyticsExportEventPayload) => {
    const file = generateAndUploadCsvStep(input)
    const notified = notifyExportReadyStep({ event: input, file })
    return new WorkflowResponse(notified)
  }
)
