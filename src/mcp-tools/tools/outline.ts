import type { MCPTool, MCPToolDefinition, MCPToolInputSchema } from "./types.js";
import { outlineClient } from "../../services/outline.js";
import { outlineMcpClient } from "../../services/outline-mcp.js";

export const outlineSearchTool: MCPTool = {
  name: "outlineSearch",
  description: "Search documents in Outline wiki by title.",
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string", description: "Search keywords to find documents by title" },
      limit: { type: "number", description: "Max results (default: 25)" },
      statusFilter: {
        type: "string",
        description: "Comma-separated statuses: draft, published, archived (default: draft,published). Example: 'draft,published'",
      },
      dateFilter: {
        type: "string",
        description: "Filter by last updated: day, week, month, year (default: day)",
      },
      direction: {
        type: "string",
        description: "Sort direction: ASC or DESC (default: ASC)",
      },
    },
    required: ["query"],
  },
  handler: async (input) => {
    const query = input.query as string;
    if (!query) return { success: false, error: "query is required" };
    const limit = (input.limit as number) || 25;
    const statusFilter = (input.statusFilter as string)?.split(",").map((s) => s.trim()).filter(Boolean) || ["draft", "published"];
    const dateFilter = input.dateFilter as string || "day";
    const direction = (input.direction as string) || "ASC";

    const result = await outlineClient.searchTitles(query, limit, 0, statusFilter, direction, dateFilter);
    return JSON.stringify(result.data, null, 2);
  },
};

export const outlineGetDocumentTool: MCPTool = {
  name: "outlineGetDocument",
  description: "Get the full content (markdown text) of an Outline document by its ID.",
  inputSchema: {
    type: "object",
    properties: {
      documentId: { type: "string", description: "Document UUID or urlId" },
    },
    required: ["documentId"],
  },
  handler: async (input) => {
    const documentId = input.documentId as string;
    if (!documentId) return { success: false, error: "documentId is required" };

    const result = await outlineClient.getDocument(documentId);
    return JSON.stringify(result.data, null, 2);
  },
};

export const outlineCreateDocumentTool: MCPTool = {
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
  handler: async (input) => {
    const title = input.title as string;
    const text = input.text as string;
    const collectionId = input.collectionId as string | undefined;
    const parentDocumentId = input.parentDocumentId as string | undefined;
    const publish = input.publish !== false;

    if (!title?.trim()) return { success: false, error: "title is required" };
    if (!text?.trim()) return { success: false, error: "text is required" };

    try {
      const canPublish = publish && (!!collectionId || !!parentDocumentId);
      const result = await outlineClient.createDocument(title, text, collectionId, parentDocumentId, publish);
      const doc = result.data as Record<string, unknown>;
      return {
        success: true,
        message: canPublish ? "Document created successfully" : "Document created as draft (publish requires collectionId or parentDocumentId)",
        document: {
          id: doc.id,
          title: doc.title,
          url: doc.url,
          published: doc.publishedAt !== null,
        },
      };
    } catch (error: any) {
      return { success: false, error: error.message || "Error creating document in Outline" };
    }
  },
};

export const outlineUpdateDocumentTool: MCPTool = {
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
  handler: async (input) => {
    const id = input.id as string;
    if (!id) return { success: false, error: "id is required" };

    try {
      const result = await outlineClient.updateDocument(id, {
        title: input.title as string | undefined,
        text: input.text as string | undefined,
        publish: input.publish as boolean | undefined,
        collectionId: input.collectionId as string | undefined,
      });
      return {
        success: true,
        message: "Document updated successfully",
        documentId: id,
      };
    } catch (error: any) {
      return { success: false, error: error.message || "Error updating document in Outline" };
    }
  },
};

export const outlineListCollectionsTool: MCPTool = {
  name: "outlineListCollections",
  description: "List all collections (spaces) available in the Outline wiki.",
  inputSchema: {
    type: "object",
    properties: {
      limit: { type: "number", description: "Max results (default: 25)" },
    },
    required: [],
  },
  handler: async (input) => {
    const limit = (input.limit as number) || 25;
    const result = await outlineClient.listCollections(undefined, limit);
    return JSON.stringify(result.data, null, 2);
  },
};

export const outlineListDocumentsTool: MCPTool = {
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
  handler: async (input) => {
    const collectionId = input.collectionId as string | undefined;
    const parentDocumentId = input.parentDocumentId as string | undefined;
    const limit = (input.limit as number) || 25;

    const result = await outlineClient.listDocuments(collectionId, parentDocumentId, limit);
    return JSON.stringify(result.data, null, 2);
  },
};

const outlineStaticDefinitions: MCPToolDefinition[] = [
  { name: outlineSearchTool.name, description: outlineSearchTool.description, inputSchema: outlineSearchTool.inputSchema },
  { name: outlineGetDocumentTool.name, description: outlineGetDocumentTool.description, inputSchema: outlineGetDocumentTool.inputSchema },
  { name: outlineCreateDocumentTool.name, description: outlineCreateDocumentTool.description, inputSchema: outlineCreateDocumentTool.inputSchema },
  { name: outlineUpdateDocumentTool.name, description: outlineUpdateDocumentTool.description, inputSchema: outlineUpdateDocumentTool.inputSchema },
  { name: outlineListCollectionsTool.name, description: outlineListCollectionsTool.description, inputSchema: outlineListCollectionsTool.inputSchema },
  { name: outlineListDocumentsTool.name, description: outlineListDocumentsTool.description, inputSchema: outlineListDocumentsTool.inputSchema },
];

const staticOutlineToolNames = outlineStaticDefinitions.map((t) => t.name);

export function getOutlineDefinitions(): MCPToolDefinition[] {
  if (outlineMcpClient.isReady) {
    const mcpDefs = outlineMcpClient.getToolDefinitions();
    return mcpDefs.length > 0 ? mcpDefs : outlineStaticDefinitions;
  }
  return outlineStaticDefinitions;
}

export function getStaticOutlineToolNames(): string[] {
  return staticOutlineToolNames;
}

export function getOutlineToolNames(): string[] {
  if (outlineMcpClient.isReady) {
    return outlineMcpClient.getToolDefinitions().map((t) => t.name);
  }
  return staticOutlineToolNames;
}

function normalizeProps(properties: Record<string, unknown> | undefined): MCPToolInputSchema["properties"] {
  const result: MCPToolInputSchema["properties"] = {};
  if (!properties) return result;
  for (const [key, val] of Object.entries(properties)) {
    const prop = val as Record<string, unknown> || {};
    const propType = (prop.type as string) || "string";
    result[key] = {
      type: propType,
      description: (prop.description as string) || "",
      ...(propType === "array" && prop.items ? { items: prop.items as Record<string, unknown> } : {}),
    };
  }
  return result;
}

export function getDynamicOutlineTools(): MCPTool[] {
  if (!outlineMcpClient.isReady) return [];
  return outlineMcpClient.getCachedTools().map((tool) => ({
    name: `outline_${tool.name}`,
    description: tool.description || `Outline tool: ${tool.name}`,
    inputSchema: {
      type: "object",
      properties: normalizeProps(tool.inputSchema.properties),
      required: tool.inputSchema.required || [],
    },
    handler: async (input) => {
      try {
        const result = await outlineMcpClient.callTool(tool.name, input);
        const text = result.content
          ?.map((c: any) => (c.type === "text" ? c.text : JSON.stringify(c)))
          .filter(Boolean)
          .join("\n");
        return text || JSON.stringify(result);
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },
  }));
}
