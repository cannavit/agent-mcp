import mongoose, { Schema, model, Model, Document } from "mongoose";

export interface IIntegration extends Document {
  provider: string;
  ownerId: string;
  portfolioId?: string;
  name?: string;
  type?: string;
  config: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

const IntegrationSchema = new Schema<IIntegration>({
  provider: { type: String, required: true },
  ownerId: { type: String, index: true },
  portfolioId: { type: String, index: true },
  name: { type: String },
  type: { type: String },
  config: { type: Schema.Types.Mixed, default: {} },
}, { timestamps: true, collection: "Integration" });

export const IntegrationModel: Model<IIntegration> =
  mongoose.models.Integration || model<IIntegration>("Integration", IntegrationSchema);
