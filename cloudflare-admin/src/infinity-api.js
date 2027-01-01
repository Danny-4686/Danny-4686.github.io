export async function handleInfinityApi(
  request,
  env,
  { session, origins, json },
) {
  const path = new URL(request.url).pathname;
  const origin = request.headers.get("Origin");
  if (!origins.has(origin || ""))
    return json({ error: "Origin not allowed." }, 403);
  if (!session.authenticated || !session.user?.id)
    return json({ error: "Sign in to CloudLab to fly together." }, 401);
  if (request.method !== "GET")
    return json({ error: "Method not allowed." }, 405);
  if (!env.INFINITY)
    return json({ error: "Online sector is not configured." }, 503);
  if (!["/v1/infinity/socket", "/v1/infinity/progress"].includes(path))
    return json({ error: "Not found." }, 404);
  if (
    path.endsWith("/socket") &&
    request.headers.get("Upgrade")?.toLowerCase() !== "websocket"
  )
    return json({ error: "WebSocket upgrade required." }, 426);
  const headers = new Headers({
    "X-Infinity-User": String(session.user.id),
    "X-Infinity-Name": String(session.user.username),
  });
  if (path.endsWith("/socket")) headers.set("Upgrade", "websocket");
  const result = await env.INFINITY.get(
    env.INFINITY.idFromName("haven-v1"),
  ).fetch(
    `https://infinity.internal/${path.endsWith("/socket") ? "socket" : "progress"}`,
    { headers },
  );
  if (result.status === 101) return result;
  if (result.headers.get("Content-Type")?.includes("application/json"))
    return json(await result.json(), result.status);
  return json({ error: await result.text() }, result.status);
}
