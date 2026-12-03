const apiKey = process.env.NOUS_API_KEY;
const model = process.env.AI_MODEL;
const baseUrl = (process.env.AI_BASE_URL || "https://inference-api.nousresearch.com/v1").replace(/\/+$/, "");

if (!apiKey || !model) {
  console.error("Set NOUS_API_KEY and AI_MODEL in your local environment before running the Nous check.");
  process.exit(1);
}

async function request(path, body) {
  const response = await fetch(`${baseUrl}/${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}.`);
  return response.json();
}

try {
  const catalog = await request("models");
  if (!Array.isArray(catalog.data)) {
    throw new Error("Nous returned an unexpected model catalog response.");
  }
  if (!catalog.data.some(entry => entry.id === model)) {
    const hermesModels = catalog.data
      .map(entry => entry.id)
      .filter(id => typeof id === "string" && /^[A-Za-z0-9_./:-]{1,100}$/.test(id) && /hermes/i.test(id))
      .slice(0, 12);
    const available = hermesModels.length ? ` Available Hermes models: ${hermesModels.join(", ")}.` : "";
    console.warn(`AI_MODEL was not listed among ${catalog.data.length} catalog entries.${available} Trying it directly.`);
  }

  const name = "report_ready";
  const result = await request("chat/completions", {
    model,
    messages: [{ role: "user", content: "Call report_ready with ready=true." }],
    max_tokens: 128,
    tools: [
      {
        type: "function",
        function: {
          name,
          description: "Report readiness for a connection check.",
          parameters: {
            type: "object",
            properties: { ready: { type: "boolean" } },
            required: ["ready"],
            additionalProperties: false,
          },
        },
      },
    ],
    tool_choice: { type: "function", function: { name } },
  });

  const calls = result.choices?.[0]?.message?.tool_calls;
  if (calls?.length !== 1 || calls[0].function?.name !== name) {
    throw new Error("The model did not return the expected tool call.");
  }

  const args = JSON.parse(calls[0].function.arguments);
  if (args?.ready !== true || Object.keys(args).length !== 1) {
    throw new Error("The model returned invalid tool arguments.");
  }

  console.log("Nous returned the expected typed tool call.");
} catch (error) {
  console.error(error instanceof SyntaxError ? "Nous returned invalid JSON." : error.message);
  process.exitCode = 1;
}
