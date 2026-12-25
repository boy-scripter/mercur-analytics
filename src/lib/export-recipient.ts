import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import type { AnalyticsScope } from "./api-types"

const ACTOR_ENTITY: Readonly<Record<AnalyticsScope, string>> = {
  admin: "user",
  vendor: "member",
}

/** Returns the email of the signed-in person (admin user or seller member) who requested the export. */
export async function resolveExportRecipient(
  container: MedusaContainer,
  scope: AnalyticsScope,
  actorId: string | undefined
): Promise<string> {
  if (!actorId) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Exports are emailed to the signed-in user, but this request has no user."
    )
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: ACTOR_ENTITY[scope],
    fields: ["id", "email"],
    filters: { id: actorId },
  })
  const actor = data[0] as { readonly email?: string | null } | undefined
  const email = actor?.email?.trim()
  if (!email) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "No email address was found for your account, so the export cannot be emailed."
    )
  }
  return email
}
