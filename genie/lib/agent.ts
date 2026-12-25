import { createMCPClient } from "@ai-sdk/mcp";
import type { Tool, UIMessage } from "ai";
import { BACKEND_URL } from "./config";
import { decidePlaceOrder, previewSnapshot, type ConfirmedCart, type PreviewSnapshot } from "./gate";
import { toolPayload } from "./payload";

type Genie = {
  tools: Record<string, Tool>;
  prepareStep: () => { activeTools: string[] } | undefined;
  close: () => Promise<void>;
};

const ORDER_TOOLS = new Set(["preview_order", "place_order"]);
type Connection = { client: Awaited<ReturnType<typeof createMCPClient>>; tools: Record<string, Tool> };

const CONNECTION_TTL_MS = 5 * 60_000;
const connections = new Map<string, { connection: Promise<Connection>; expires: number }>();

async function connect(token: string): Promise<Connection> {
  const client = await createMCPClient({
    transport: { type: "http", url: `${BACKEND_URL}/mcp`, headers: { Authorization: `Bearer ${token}` } },
  });
  return { client, tools: (await client.tools()) as Record<string, Tool> };
}

function connectionFor(token: string): Promise<Connection> {
  const now = Date.now();
  const cached = connections.get(token);
  if (cached && cached.expires > now) return cached.connection;
  if (cached) void cached.connection.then(({ client }) => client.close()).catch(() => undefined);
  const connection = connect(token);
  connections.set(token, { connection, expires: now + CONNECTION_TTL_MS });
  connection.catch(() => connections.delete(token));
  return connection;
}

export function forgetAgent(token: string): void {
  const cached = connections.get(token);
  connections.delete(token);
  if (cached) void cached.connection.then(({ client }) => client.close()).catch(() => undefined);
}

export async function createGenie(token: string, messages: UIMessage[], confirmed: ConfirmedCart | null = null): Promise<Genie> {
  const { tools: shared } = await connectionFor(token);
  const tools: Record<string, Tool> = { ...shared };
  const turn: { fresh: PreviewSnapshot | null; waitingForUser: boolean } = { fresh: null, waitingForUser: false };

  const preview = shared.preview_order;
  if (preview?.execute) {
    const execute = preview.execute;
    tools.preview_order = {
      ...preview,
      execute: async (input, options) => {
        const output = await execute(input, options);
        const payload = toolPayload(output);
        if (payload.ok) turn.fresh = previewSnapshot(payload.data) ?? turn.fresh;
        return output;
      },
    };
  }

  const place = shared.place_order;
  if (place?.execute) {
    const execute = place.execute;
    tools.place_order = {
      ...place,
      execute: async (_input, options) => {
        const decision = decidePlaceOrder(messages, turn.fresh, confirmed);
        if (!decision.allow) {
          if (!decision.retry) turn.waitingForUser = true;
          throw new Error(decision.reason);
        }
        return execute(decision.input, options);
      },
    };
  }

  const prepareStep = () =>
    turn.waitingForUser ? { activeTools: Object.keys(tools).filter((name) => !ORDER_TOOLS.has(name)) } : undefined;

  return { tools, prepareStep, close: async () => undefined };
}
