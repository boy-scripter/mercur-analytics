import type { MedusaRequest } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import type { z } from "zod"

export function parseWithSchema<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  raw: unknown
): z.infer<TSchema> {
  const result = schema.safeParse(raw)
  if (!result.success) {
    const issue = result.error.issues[0]
    const path = issue?.path.join(".") || "input"
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid ${path}: ${issue?.message ?? "validation failed"}`
    )
  }
  return result.data
}

export function getActorId(req: MedusaRequest): string | undefined {
  const authContext = (req as { readonly auth_context?: { readonly actor_id?: string } }).auth_context
  return authContext?.actor_id?.trim() || undefined
}
