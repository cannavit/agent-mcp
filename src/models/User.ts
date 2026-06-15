import mongoose, { Schema, model, Model, Document } from "mongoose";

export type UserRole = "ADMIN" | "DEVELOPER" | "USER";

export interface IUser extends Document {
  username: string;
  password: string;
  role: UserRole;
  mustChangePassword: boolean;
  isActive: boolean;
  createdBy?: mongoose.Types.ObjectId;
  accessTokens: string[];
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    username: { type: String, required: true, unique: true, trim: true, lowercase: true },
    password: { type: String, required: true },
    role: { type: String, enum: ["ADMIN", "DEVELOPER", "USER"], required: true, default: "USER" },
    mustChangePassword: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    accessTokens: [{ type: String }],
  },
  { timestamps: true, collection: "User" }
);

export const UserModel: Model<IUser> =
  mongoose.models.User || model<IUser>("User", UserSchema);
