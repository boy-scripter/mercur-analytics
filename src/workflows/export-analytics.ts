import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { buildAnalyticsCsv, computeAnalytics } from "../lib/analytics-query"
import { buildExportReadyEmail } from "../lib/export-email"
import { ANALYTICS_EXPORT_EVENT, type AnalyticsExportEventPayload } from "../lib/export-events"
import { resolveExportRecipient } from "../lib/export-recipient"

// Larger files are sent as a download link only, to stay under common email provider limits.
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024

interface CsvFileResult {
  readonly fileId: string
  readonly filename: string
  readonly rowCount: number
  readonly sizeBytes: number
}

const generateAndUploadCsvStep = createStep(
  "analytics-generate-and-upload-csv",
  async (input: AnalyticsExportEventPayload, { container }) => {
    const computation = await computeAnalytics(container, input.filters, {
      includeSellers: false,
      forcedSellerId: input.forced_seller_id,
    })

    const { filename, content, rowCount } = buildAnalyticsCsv(computation, input.dataset)
    const buffer = Buffer.from(content, "utf-8")
    const fileModule = container.resolve(Modules.FILE)

    // Private: exports hold order and revenue data, so they must not sit at a permanent public URL.
    const uploaded = await fileModule.createFiles({
      filename,
      mimeType: "text/csv",
      content: buffer.toString("base64"),
      access: "private",
    })

    const result: CsvFileResult = {
      fileId: uploaded.id,
      filename,
      rowCount,
      sizeBytes: buffer.byteLength,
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

async function readAttachmentContent(
  container: MedusaContainer,
  file: CsvFileResult
): Promise<string | null> {
  if (file.sizeBytes > MAX_ATTACHMENT_BYTES) {
    return null
  }
  try {
    const buffer = await container.resolve(Modules.FILE).getAsBuffer(file.fileId)
    return buffer.toString("base64")
  } catch (err) {
    // Some file providers cannot read files back. The email still carries the download link.
    const message = err instanceof Error ? err.message : "Unknown file error"
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`[mercur-analytics] Sending ${file.filename} without an attachment: ${message}`)
    return null
  }
}

const sendExportReadyEmailStep = createStep(
  "analytics-send-export-ready-email",
  async (
    input: { readonly event: AnalyticsExportEventPayload; readonly file: CsvFileResult },
    { container }
  ) => {
    const { event, file } = input
    const to = await resolveExportRecipient(container, event.scope, event.requested_by)
    const { url } = await container.resolve(Modules.FILE).retrieveFile(file.fileId)
    const attachmentContent = await readAttachmentContent(container, file)
    const attachments =
      attachmentContent === null
        ? null
        : [
            {
              content: attachmentContent,
              filename: file.filename,
              content_type: "text/csv",
              disposition: "attachment",
            },
          ]

    await container.resolve(Modules.NOTIFICATION).createNotifications({
      to,
      channel: "email",
      template: "analytics-export-ready",
      trigger_type: ANALYTICS_EXPORT_EVENT,
      idempotency_key: `${event.export_id}:ready`,
      data: {
        export_id: event.export_id,
        dataset: event.dataset,
        filename: file.filename,
        row_count: file.rowCount,
        download_url: url,
      },
      content: buildExportReadyEmail({
        dataset: event.dataset,
        filename: file.filename,
        rowCount: file.rowCount,
        url,
        isAttached: attachments !== null,
      }),
      attachments,
    })

    return new StepResponse(file)
  }
)

export const exportAnalyticsWorkflow = createWorkflow(
  "export-analytics-csv",
  (input: AnalyticsExportEventPayload) => {
    const file = generateAndUploadCsvStep(input)
    const sent = sendExportReadyEmailStep({ event: input, file })
    return new WorkflowResponse(sent)
  }
)
