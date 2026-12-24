import { createMCPClient } from "@ai-sdk/mcp";
import type { Tool, UIMessage } from "ai";
import { BACKEND_URL } from "./config";
import { decidePlaceOrder } from "./gate";

type Genie = { tools: Record<string, Tool>; close: () => Promise<void> };

export async function createGenie(token: string, messages: UIMessage[]): Promise<Genie> {
  const client = await createMCPClient({
    transport: { type: "http", url: `${BACKEND_URL}/mcp`, headers: { Authorization: `Bearer ${token}` } },
  });
  const tools = (await client.tools()) as Record<string, Tool>;
  const turn = { previewed: false };

  const preview = tools.preview_order;
  if (preview?.execute) {
    const execute = preview.execute;
    tools.preview_order = {
      ...preview,
      execute: async (input, options) => {
        const output = await execute(input, options);
        turn.previewed = true;
        return output;
      },
    };
  }

  const place = tools.place_order;
  if (place?.execute) {
    const execute = place.execute;
    tools.place_order = {
      ...place,
      execute: async (_input, options) => {
        const decision = decidePlaceOrder(messages, turn.previewed);
        if (!decision.allow) throw new Error(decision.reason);
        return execute(decision.input, options);
      },
    };
  }

  let closed = false;
  return {
    tools,
    close: async () => {
      if (closed) return;
      closed = true;
      await client.close();
    },
  };
}
