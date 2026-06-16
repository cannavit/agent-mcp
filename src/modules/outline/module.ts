import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { Module, type ToolDefinition } from "../base.js";
import { outlineClient } from "../../services/outline.js";
import { outlineMcpClient } from "../../services/outline-mcp.js";

type RestFallbackMap = Record<string, (args: Record<string, unknown>) => Promise<unknown>>;

const REST_FALLBACKS: RestFallbackMap = {
  search: (args) =>
    outlineClient.searchTitles(
      args.query as string,
      (args.limit as number) || 25,
      0,
      ((args.statusFilter as string) || "draft,published").split(",").map((s: string) => s.trim()),
      (args.direction as string) || "ASC",
      (args.dateFilter as string) || "day",
    ),
  read: (args) =>
    outlineClient.getDocument((args.document_id || args.id || args.documentId) as string),
  create: (args) =>
    outlineClient.createDocument(
      args.title as string,
      args.text as string,
      args.collection_id as string | undefined,
      args.parent_document_id as string | undefined,
      args.publish !== false,
    ),
  update: (args) =>
    outlineClient.updateDocument((args.id || args.document_id) as string, {
      title: args.title as string | undefined,
      text: args.text as string | undefined,
      publish: args.publish as boolean | undefined,
      collectionId: args.collection_id as string | undefined,
    }),
  list_documents: (args) =>
    outlineClient.listDocuments(
      args.collection_id as string | undefined,
      args.parent_document_id as string | undefined,
      (args.limit as number) || 25,
    ),
  list_collections: (args) =>
    outlineClient.listCollections(
      args.query as string | undefined,
      (args.limit as number) || 25,
    ),
};

function convertInputSchema(mcpSchema: {
  type?: string;
  properties?: Record<string, unknown>;
  required?: string[];
}): Record<string, z.ZodTypeAny> {
  const shape: Record<string, z.ZodTypeAny> = {};
  if (mcpSchema.properties) {
    for (const [key, prop] of Object.entries(mcpSchema.properties)) {
      const propObj = prop as Record<string, unknown>;
      const isRequired = mcpSchema.required?.includes(key);
      const desc = (propObj.description as string) || "";

      let field: z.ZodTypeAny;
      switch (propObj.type) {
        case "string":
          field = z.string().describe(desc);
          break;
        case "number":
        case "integer":
          field = z.number().describe(desc);
          break;
        case "boolean":
          field = z.boolean().describe(desc);
          break;
        case "array":
          field = z.array(z.unknown()).describe(desc);
          break;
        default:
          field = z.unknown().describe(desc);
      }

      shape[key] = isRequired ? field : field.optional();
    }
  }
  return shape;
}

export class OutlineModule extends Module {
  readonly name = "outline";
  private dynamicTools: ToolDefinition[] | null = null;

  register(server: McpServer): void {
    if (outlineMcpClient.isReady) {
      this.registerMcpTools(server);
    } else if (outlineClient.isConfigured) {
      this.registerRestTools(server);
    }
  }

  private registerMcpTools(server: McpServer): void {
    const tools = outlineMcpClient.getCachedTools();
    this.dynamicTools = outlineMcpClient.getToolDefinitions();

    for (const tool of tools) {
      const prefixedName = `outline_${tool.name}`;
      const description = tool.description || `Outline tool: ${tool.name}`;

      const inputSchema = Object.keys(convertInputSchema(tool.inputSchema)).length > 0
        ? z.object(convertInputSchema(tool.inputSchema))
        : z.object({}).passthrough();

      server.registerTool(
        prefixedName,
        {
          title: `Outline ${tool.name}`,
          description,
          inputSchema,
          annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: false,
          },
        },
        async (args: Record<string, unknown>) => {
          try {
            const result = await outlineMcpClient.callTool(tool.name, args);
            const text = result.content
              ?.map((c) => (c.type === "text" ? c.text : JSON.stringify(c)))
              .filter(Boolean)
              .join("\n");
            return {
              content: [{ type: "text" as const, text: text || JSON.stringify(result) }],
              isError: result.isError,
            };
          } catch (mcpError: any) {
            const fallbackHandler = REST_FALLBACKS[tool.name];
            if (fallbackHandler && outlineClient.isConfigured) {
              try {
                const fallbackResult = await fallbackHandler(args);
                return {
                  content: [{ type: "text" as const, text: JSON.stringify(fallbackResult, null, 2) }],
                };
              } catch (fallbackError: any) {
                return {
                  content: [{ type: "text" as const, text: `MCP Error: ${mcpError.message}. REST Fallback Error: ${fallbackError.message}` }],
                  isError: true,
                };
              }
            }
            return {
              content: [{ type: "text" as const, text: `Error: ${mcpError.message}` }],
              isError: true,
            };
          }
        },
      );
    }
  }

  private registerRestTools(server: McpServer): void {
    const restToolDefs = this.buildRestToolDefinitions();
    if (!restToolDefs.length) return;

    server.registerTool(
      "outlineSearch",
      {
        title: "Outline Search Documents",
        description: "Search documents in Outline wiki by title.",
        inputSchema: {
          query: z.string().describe("Search keywords to find documents by title"),
          limit: z.number().optional().describe("Max results (default: 25)"),
          statusFilter: z.string().optional().describe("Comma-separated statuses: draft, published, archived (default: draft,published). Example: 'draft,published'"),
          dateFilter: z.string().optional().describe("Filter by last updated: day, week, month, year (default: day)"),
          direction: z.string().optional().describe("Sort direction: ASC or DESC (default: ASC)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async ({ query, limit, statusFilter, dateFilter, direction }) => {
        try {
          const filter = statusFilter?.split(",").map((s: string) => s.trim()).filter(Boolean) || ["draft", "published"];
          const result = await outlineClient.searchTitles(query, limit || 25, 0, filter, direction || "ASC", dateFilter || "day");
          return { content: [{ type: "text" as const, text: JSON.stringify(result.data, null, 2) }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "outlineGetDocument",
      {
        title: "Outline Get Document",
        description: "Get the full content (markdown text) of an Outline document by its ID.",
        inputSchema: {
          documentId: z.string().describe("Document UUID or urlId"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async ({ documentId }) => {
        try {
          const result = await outlineClient.getDocument(documentId);
          return { content: [{ type: "text" as const, text: JSON.stringify(result.data, null, 2) }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "outlineCreateDocument",
      {
        title: "Outline Create Document",
        description: "Create a new document in Outline wiki. CollectionId and parentDocumentId are optional.",
        inputSchema: {
          title: z.string().describe("Document title (required)"),
          text: z.string().describe("Document body in markdown format (required)"),
          collectionId: z.string().optional().describe("Collection UUID (optional)"),
          parentDocumentId: z.string().optional().describe("Parent document UUID for nesting (optional)"),
          publish: z.boolean().optional().describe("Publish immediately (default: true)"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      async ({ title, text, collectionId, parentDocumentId, publish }) => {
        try {
          if (!title?.trim()) return { content: [{ type: "text" as const, text: "Error: title is required" }], isError: true };
          if (!text?.trim()) return { content: [{ type: "text" as const, text: "Error: text is required" }], isError: true };
          const willPublish = publish !== false && (!!collectionId || !!parentDocumentId);
          const result = await outlineClient.createDocument(title, text, collectionId, parentDocumentId, publish !== false);
          const doc = result.data as Record<string, unknown>;
          return {
            content: [{
              type: "text" as const,
              text: JSON.stringify({
                success: true,
                message: willPublish ? "Document created successfully" : "Document created as draft (publish requires collectionId or parentDocumentId)",
                document: { id: doc.id, title: doc.title, url: doc.url, published: doc.publishedAt !== null },
              }, null, 2),
            }],
          };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "outlineUpdateDocument",
      {
        title: "Outline Update Document",
        description: "Update an existing Outline document (title, content, publish, move collection).",
        inputSchema: {
          id: z.string().describe("Document ID to update (required)"),
          title: z.string().optional().describe("New title (optional)"),
          text: z.string().optional().describe("New markdown body (optional)"),
          publish: z.boolean().optional().describe("Publish the document (optional)"),
          collectionId: z.string().optional().describe("Move to another collection (optional)"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      async ({ id, title, text, publish, collectionId }) => {
        try {
          const result = await outlineClient.updateDocument(id, { title, text, publish, collectionId });
          return { content: [{ type: "text" as const, text: JSON.stringify({ success: true, message: "Document updated successfully", documentId: id }, null, 2) }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "outlineListCollections",
      {
        title: "Outline List Collections",
        description: "List all collections (spaces) available in the Outline wiki.",
        inputSchema: {
          limit: z.number().optional().describe("Max results (default: 25)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async ({ limit }) => {
        try {
          const result = await outlineClient.listCollections(undefined, limit || 25);
          return { content: [{ type: "text" as const, text: JSON.stringify(result.data, null, 2) }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "outlineListDocuments",
      {
        title: "Outline List Documents",
        description: "List documents in Outline, optionally filtered by collection or parent document.",
        inputSchema: {
          collectionId: z.string().optional().describe("Filter by collection UUID"),
          parentDocumentId: z.string().optional().describe("Filter by parent document UUID"),
          limit: z.number().optional().describe("Max results (default: 25)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async ({ collectionId, parentDocumentId, limit }) => {
        try {
          const result = await outlineClient.listDocuments(collectionId, parentDocumentId, limit || 25);
          return { content: [{ type: "text" as const, text: JSON.stringify(result.data, null, 2) }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );
  }

  listTools(): ToolDefinition[] {
    if (outlineMcpClient.isReady) {
      return outlineMcpClient.getToolDefinitions();
    }
    if (!outlineClient.isConfigured) return [];
    return this.buildRestToolDefinitions();
  }

  private buildRestToolDefinitions(): ToolDefinition[] {
    return [
      {
        name: "outlineSearch",
        description: "Search documents in Outline wiki by title.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Search keywords to find documents by title" },
            limit: { type: "number", description: "Max results (default: 25)" },
            statusFilter: { type: "string", description: "Comma-separated statuses: draft, published, archived (default: draft,published). Example: 'draft,published'" },
            dateFilter: { type: "string", description: "Filter by last updated: day, week, month, year (default: day)" },
            direction: { type: "string", description: "Sort direction: ASC or DESC (default: ASC)" },
          },
          required: ["query"],
        },
      },
      {
        name: "outlineGetDocument",
        description: "Get the full content (markdown text) of an Outline document by its ID.",
        inputSchema: {
          type: "object",
          properties: {
            documentId: { type: "string", description: "Document UUID or urlId" },
          },
          required: ["documentId"],
        },
      },
      {
        name: "outlineCreateDocument",
        description: "Create a new document in Outline wiki. CollectionId and parentDocumentId are optional.",
        inputSchema: {
          type: "object",
          properties: {
            title: { type: "string", description: "Document title (required)" },
            text: { type: "string", description: "Document body in markdown format (required)" },
            collectionId: { type: "string", description: "Collection UUID (optional)" },
            parentDocumentId: { type: "string", description: "Parent document UUID for nesting (optional)" },
            publish: { type: "boolean", description: "Publish immediately (default: true)" },
          },
          required: ["title", "text"],
        },
      },
      {
        name: "outlineUpdateDocument",
        description: "Update an existing Outline document (title, content, publish, move collection).",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string", description: "Document ID to update (required)" },
            title: { type: "string", description: "New title (optional)" },
            text: { type: "string", description: "New markdown body (optional)" },
            publish: { type: "boolean", description: "Publish the document (optional)" },
            collectionId: { type: "string", description: "Move to another collection (optional)" },
          },
          required: ["id"],
        },
      },
      {
        name: "outlineListCollections",
        description: "List all collections (spaces) available in the Outline wiki.",
        inputSchema: {
          type: "object",
          properties: {
            limit: { type: "number", description: "Max results (default: 25)" },
          },
          required: [],
        },
      },
      {
        name: "outlineListDocuments",
        description: "List documents in Outline, optionally filtered by collection or parent document.",
        inputSchema: {
          type: "object",
          properties: {
            collectionId: { type: "string", description: "Filter by collection UUID" },
            parentDocumentId: { type: "string", description: "Filter by parent document UUID" },
            limit: { type: "number", description: "Max results (default: 25)" },
          },
          required: [],
        },
      },
    ];
  }
}
