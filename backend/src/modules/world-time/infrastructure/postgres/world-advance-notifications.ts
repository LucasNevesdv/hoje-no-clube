import { Client } from "pg";

// The payload is empty. Workers claim authorized jobs from the durable queue.
export const worldAdvanceChannel = "futebas_world_advance";

export function worldAdvanceNotifications(connectionString: string, wake: () => void) {
  const client = new Client({ connectionString, application_name: "futebas-world-advance-listener",
    connectionTimeoutMillis: 5000 });
  let closed = false;
  const disconnected = () => {
    if (!closed) console.warn("Sinal do calendário indisponível. O worker continua consultando a fila.");
  };
  client.on("error", disconnected);
  client.on("notification", message => {
    if (!closed && message.channel === worldAdvanceChannel) wake();
  });
  return {
    async start() {
      await client.connect();
      if (!closed) await client.query("LISTEN " + worldAdvanceChannel);
    },
    async close() {
      if (closed) return;
      closed = true;
      await client.end();
    }
  };
}
