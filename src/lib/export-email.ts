import type { AnalyticsExportDataset } from "./api-types"

const DATASET_LABELS: Readonly<Record<AnalyticsExportDataset, string>> = {
  overview: "Analytics Overview",
  orders: "Orders",
  coupons: "Coupon Performance",
}

interface EmailContent {
  readonly subject: string
  readonly text: string
  readonly html: string
}

interface ReadyEmailInput {
  readonly dataset: AnalyticsExportDataset
  readonly filename: string
  readonly rowCount: number
  readonly url: string
  readonly isAttached: boolean
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function renderLayout(title: string, bodyHtml: string, footer: string): string {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background-color:#f4f4f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:8px;padding:40px;">
          <tr><td style="font-size:20px;font-weight:600;color:#18181b;padding-bottom:16px;">${escapeHtml(title)}</td></tr>
          <tr><td style="font-size:14px;color:#52525b;line-height:1.6;">${bodyHtml}</td></tr>
          <tr><td style="font-size:12px;color:#71717a;padding-top:32px;">${escapeHtml(footer)}</td></tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

export function buildExportReadyEmail(input: ReadyEmailInput): EmailContent {
  const title = `Your ${DATASET_LABELS[input.dataset]} export is ready`
  const rows = `${input.rowCount} ${input.rowCount === 1 ? "row" : "rows"}`
  const attachedNote = input.isAttached ? " The CSV file is attached to this email." : ""
  const footer =
    "The download link may expire. If it does, request a new export from the Analytics page."

  return {
    subject: title,
    text: `${title}\n\n${input.filename} (${rows}).${attachedNote}\n\nDownload: ${input.url}\n\n${footer}`,
    html: renderLayout(
      title,
      `<strong>${escapeHtml(input.filename)}</strong> (${rows}).${attachedNote}
      <br><br>
      <a href="${escapeHtml(input.url)}" style="display:inline-block;background-color:#18181b;color:#fff;padding:12px 24px;text-decoration:none;border-radius:6px;font-weight:500;">Download CSV</a>`,
      footer
    ),
  }
}

export function buildExportFailedEmail(
  dataset: AnalyticsExportDataset,
  exportId: string
): EmailContent {
  const title = `Your ${DATASET_LABELS[dataset]} export failed`
  const body = "We could not generate your CSV export. Please try again from the Analytics page."
  const footer = `Reference: ${exportId}`

  return {
    subject: title,
    text: `${title}\n\n${body}\n\n${footer}`,
    html: renderLayout(title, escapeHtml(body), footer),
  }
}
