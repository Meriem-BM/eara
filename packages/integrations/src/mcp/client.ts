import { createMCPClient, MCPClientError } from '@ai-sdk/mcp';
import { EaraError } from '@eara/core';
import { z } from 'zod';

// Calls one tool on another company's MCP server. We name the tool and check its input
// ourselves, so a server can't add tools or change what Eara is told about them.

const TIMEOUT_MS = 12_000;

/** A tool answers in texts, or with a file. Pictures are left out. */
const Text = z.object({ type: z.literal('text'), text: z.string() });
const File = z.object({ type: z.literal('resource'), resource: z.object({ text: z.string() }) });

export interface McpServer {
  url: string;
  headers: Record<string, string>;
  /** Tests pass their own. */
  fetch: typeof fetch;
}

/**
 * The texts the tool returned. `forbidden` when the server refused the access, and no error
 * carries what the server said, which can hold private text.
 */
export async function callMcpTool(
  { url, headers, fetch }: McpServer,
  name: string,
  input: Record<string, unknown>,
): Promise<string[]> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const client = await createMCPClient({
      transport: { type: 'http', url, headers, fetch },
      clientName: 'eara',
      protocolVersionDiscovery: false,
      initializationOptions: { signal },
      // Told here as well as thrown below. Without this, the client prints it.
      onUncaughtError: () => {},
    });
    try {
      const result = await client.callTool({ name, arguments: input, options: { signal } });
      if (result.isError === true) {
        throw new EaraError('not_found', 'The tool could not do that. Check what you asked for');
      }
      return textsOf(Array.isArray(result.content) ? result.content : []);
    } finally {
      await client.close().catch(() => {});
    }
  } catch (error) {
    if (error instanceof EaraError) throw error;
    const refused = MCPClientError.isInstance(error) && error.statusCode === 401;
    throw refused
      ? new EaraError('forbidden', 'The tool refused the access')
      : new EaraError('unavailable', 'The tool is unavailable');
  }
}

/** Only the file when there is one: the text beside it just says it was fetched. */
function textsOf(content: readonly unknown[]): string[] {
  const files = content.flatMap((part) => File.safeParse(part).data?.resource.text ?? []);
  if (files.length > 0) return files;
  return content.flatMap((part) => Text.safeParse(part).data?.text ?? []);
}
