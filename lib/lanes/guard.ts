// This server starts and stops other servers, so it only answers this machine's own browser:
// - the Host check stops a web page from reaching it through a hostname pointed at 127.0.0.1 (DNS rebinding)
// - the Origin check stops any other site from sending it a command
// (the dev and start scripts also bind it to 127.0.0.1, so nothing else on the network can connect)
export function guard(request: Request): Response | null {
  const host = request.headers.get("host") ?? ""
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return Response.json({ error: "Open this page as localhost." }, { status: 403 })
  if (request.method === "GET") return null

  let origin = ""
  try {
    origin = new URL(request.headers.get("origin") ?? "").host
  } catch {}
  if (origin !== host) return Response.json({ error: "Commands are only accepted from this page." }, { status: 403 })
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "Send JSON." }, { status: 415 })
  return null
}
