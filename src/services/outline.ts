import { config } from "../config/env.js";

interface OutlineResponse {
  ok: boolean;
  status: number;
  data: unknown;
  pagination?: {
    limit: number;
    offset: number;
    nextPath: string;
  };
}

export class OutlineClient {
  private baseUrl: string;
  private apiKey: string;

  constructor() {
    this.baseUrl = `${config.outlineUrl.replace(/\/+$/, "")}/api`;
    this.apiKey = config.outlineApiKey;
  }

  get isConfigured(): boolean {
    return !!this.apiKey;
  }

  async post(endpoint: string, data: Record<string, unknown> = {}): Promise<OutlineResponse> {
    if (!this.apiKey) {
      throw new Error("OUTLINE_DOC environment variable is not set");
    }
    const res = await fetch(`${this.baseUrl}/${endpoint}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(data),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Outline API error (${res.status}): ${errText}`);
    }

    return res.json() as Promise<OutlineResponse>;
  }

  async searchTitles(
    query: string,
    limit = 25,
    offset = 0,
    statusFilter?: string[],
    direction = "ASC",
    dateFilter?: string,
  ) {
    const payload: Record<string, unknown> = {
      query, limit, offset, direction,
    };
    if (statusFilter?.length) payload.statusFilter = statusFilter;
    if (dateFilter) payload.dateFilter = dateFilter;
    return this.post("documents.search_titles", payload);
  }

  async getDocument(documentId: string) {
    return this.post("documents.info", { id: documentId });
  }

  async createDocument(
    title: string,
    text: string,
    collectionId?: string | null,
    parentDocumentId?: string | null,
    publish = true,
  ) {
    const canPublish = publish && (!!collectionId || !!parentDocumentId);
    return this.post("documents.create", {
      title,
      text,
      publish: canPublish,
      collectionId: collectionId ?? null,
      parentDocumentId: parentDocumentId ?? null,
      fullWidth: false,
    });
  }

  async updateDocument(
    documentId: string,
    updates: { title?: string; text?: string; publish?: boolean; collectionId?: string },
  ) {
    const payload: Record<string, unknown> = { id: documentId };
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.text !== undefined) payload.text = updates.text;
    if (updates.publish !== undefined) payload.publish = updates.publish;
    if (updates.collectionId !== undefined) payload.collectionId = updates.collectionId;
    return this.post("documents.update", payload);
  }

  async listCollections(query?: string, limit = 25, offset = 0) {
    return this.post("collections.list", { query, limit, offset });
  }

  async listDocuments(collectionId?: string, parentDocumentId?: string, limit = 25, offset = 0) {
    return this.post("documents.list", { collectionId, parentDocumentId, limit, offset });
  }
}

export const outlineClient = new OutlineClient();
