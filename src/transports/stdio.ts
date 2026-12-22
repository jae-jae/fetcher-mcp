import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { TransportProvider } from "./types.js";
import { logger } from "../utils/logger.js";

/**
 * Stdio Transport Provider implementation
 * Handles MCP communication via standard input/output
 */
export class StdioTransportProvider implements TransportProvider {
  private transport: StdioServerTransport | null = null;

  /**
   * Connect server to Stdio transport
   * @param createServer Create an MCP server for each transport
   */
  async connect(createServer: () => Server): Promise<void> {
    logger.info("[Transport] Connecting server using Stdio transport");
    this.transport = new StdioServerTransport();
    await createServer().connect(this.transport);
    logger.info("[Transport] Stdio transport connected");
  }

  /**
   * Close Stdio transport connection
   */
  async close(): Promise<void> {
    if (this.transport) {
      logger.info("[Transport] Closing Stdio transport");
      this.transport.close();
      this.transport = null;
    }
  }
}
