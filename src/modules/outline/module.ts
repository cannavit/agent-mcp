import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { Module, type ToolDefinition } from "../base.js";
import { outlineClient } from "../../services/outline.js";

export class OutlineModule extends Module {
  readonly name = "outline";

  register(server: McpServer): void {
    if (!outlineClient.isConfigured) {
      console.error("[Outline] OUTLINE_DOC not set — skipping tool registration");
      return;
    }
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
    if (!outlineClient.isConfigured) return [];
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
