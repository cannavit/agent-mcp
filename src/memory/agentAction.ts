import mongoose, { Schema, model, Model } from "mongoose";

export interface IAgentActionItem {
  signalId: string;
  action: "KEEP" | "BUY" | "SELL" | "SKIP" | "OPEN_LONG" | "CLOSE_LONG" | "OPEN_SHORT" | "CLOSE_SHORT";
  orderId: string;
  confidence: number;
  capital: number;
  justification: string;
}

export interface IAgentActionReport {
  portfolioId: string;
  model: string;
  portfolioStatus: string;
  actions: IAgentActionItem[];
  createdAt: Date;
}

const AgentActionItemSchema = new Schema<IAgentActionItem>({
  signalId: { type: String, required: true },
  action: {
    type: String,
    enum: ["KEEP", "BUY", "SELL", "SKIP", "OPEN_LONG", "CLOSE_LONG", "OPEN_SHORT", "CLOSE_SHORT"],
    required: true,
  },
  orderId: { type: String, default: "" },
  confidence: { type: Number, required: true, min: 0, max: 1 },
  capital: { type: Number, default: 0 },
  justification: { type: String, required: true },
}, { _id: false });

const AgentActionReportSchema = new Schema<IAgentActionReport>({
  portfolioId: { type: String, required: true, index: true },
  model: { type: String, default: "minimax/minimax-m2.5" },
  portfolioStatus: { type: String, required: true },
  actions: [AgentActionItemSchema],
  createdAt: { type: Date, default: Date.now },
}, { collection: "AgentActions" });

export const AgentActionReportModel: Model<IAgentActionReport> =
  mongoose.models.AgentActionReport || model<IAgentActionReport>("AgentActionReport", AgentActionReportSchema);

export async function saveAgentActionReport(raw: {
  portfolioId: string;
  model?: string;
  portfolioStatus: string;
  actions: IAgentActionItem[];
  createdAt?: Date | string;
}) {
  return AgentActionReportModel.create({
    portfolioId: raw.portfolioId,
    model: raw.model || "minimax/minimax-m2.5",
    portfolioStatus: raw.portfolioStatus,
    actions: raw.actions,
    createdAt: raw.createdAt ? new Date(raw.createdAt) : new Date(),
  });
}

export async function listAgentActionReports(portfolioId: string, limit = 10) {
  return AgentActionReportModel.find({ portfolioId }).sort({ createdAt: -1 }).limit(limit).lean();
}
