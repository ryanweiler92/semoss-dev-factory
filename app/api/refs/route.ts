import { guard } from "@/lib/lanes/guard"
import { readRefs } from "@/lib/lanes/state"

export async function GET(request: Request) {
  return guard(request) ?? Response.json(await readRefs())
}
