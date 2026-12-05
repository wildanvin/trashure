import "server-only";

type Tool = { name: string; description: string; parameters: object };

export function nousConfigured() {
  return Boolean(process.env.NOUS_API_KEY && process.env.AI_MODEL);
}

export async function completeNous(body: object, signal: AbortSignal) {
  const response = await fetch("https://inference-api.nousresearch.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.NOUS_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error(`Nous completion failed (${response.status})`);

  return (await response.json()).choices?.[0]?.message;
}

export function parseNousJson(content: unknown): unknown {
  if (typeof content !== "string" || content.length > 12_000) throw new Error("Missing Nous JSON response");
  return JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
}

export async function callNous(
  tool: Tool,
  instructions: string,
  data: object,
  signal: AbortSignal,
  options?: { maxTokens?: number },
): Promise<unknown> {
  const message = await completeNous(
    {
      model: process.env.AI_MODEL,
      messages: [
        { role: "system", content: instructions },
        { role: "user", content: JSON.stringify(data) },
      ],
      tools: [{ type: "function", function: tool }],
      tool_choice: { type: "function", function: { name: tool.name } },
      max_tokens: options?.maxTokens ?? 1600,
    },
    signal,
  );
  const calls = message?.tool_calls;
  if (Array.isArray(calls) && calls.length) {
    if (calls.length !== 1 || calls[0]?.function?.name !== tool.name) throw new Error("Unexpected Nous tool call");
    return JSON.parse(calls[0].function.arguments);
  }
  return parseNousJson(message?.content);
}
