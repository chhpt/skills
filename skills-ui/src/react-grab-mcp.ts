import { getGlobalApi } from "react-grab";
import type { AgentContext } from "react-grab";

const MCP_PORT = 4723;
const CONTEXT_URL = `http://localhost:${MCP_PORT}/context`;

async function sendContext(content: unknown, prompt?: string) {
  await fetch(CONTEXT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, prompt }),
  }).catch(() => {});
}

function attachMcpPlugin() {
  const api = getGlobalApi();
  if (!api) return false;

  api.registerPlugin({
    name: "mcp",
    hooks: {
      onCopySuccess(_elements, content) {
        void sendContext([content]);
      },
      async transformAgentContext(context: AgentContext) {
        await sendContext(context.content, context.prompt);
        return context;
      },
    },
  });
  return true;
}

if (!attachMcpPlugin()) {
  window.addEventListener(
    "react-grab:init",
    () => {
      attachMcpPlugin();
    },
    { once: true },
  );
}
