import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { UserModel, type IUser, type UserRole } from "../models/User.js";
import { authConfig } from "../config/env.js";

const SALT_ROUNDS = 12;
const TOKEN_PREFIX = "agenttask_";

function generateTemporaryPassword(): string {
  return crypto.randomBytes(4).toString("hex");
}

function generateAccessTokenValue(): string {
  return `${TOKEN_PREFIX}${crypto.randomBytes(16).toString("hex")}`;
}

export function signJwt(user: IUser): string {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, authConfig.jwtSecret, {
    expiresIn: authConfig.jwtExpiresIn,
  } as any);
}

export async function isFirstUser(): Promise<boolean> {
  const count = await UserModel.countDocuments();
  return count === 0;
}

export async function seedAdminUser(): Promise<void> {
  // Drop stale indexes (e.g. legacy email index)
  await UserModel.syncIndexes().catch((err) =>
    console.error("[User] Failed to sync indexes:", err)
  );

  const count = await UserModel.countDocuments();
  if (count > 0) return;

  const seedUsername = process.env.ADMIN_USERNAME || "admin";
  const seedPassword = process.env.ADMIN_PASSWORD || generateTemporaryPassword();
  const hashed = await bcrypt.hash(seedPassword, SALT_ROUNDS);

  await UserModel.create({
    username: seedUsername,
    password: hashed,
    role: "ADMIN",
    mustChangePassword: !process.env.ADMIN_PASSWORD,
    isActive: true,
  });

  console.error("");
  console.error("═══════════════════════════════════════════");
  console.error("  First-time setup — Admin user created");
  console.error(`  Username: ${seedUsername}`);
  console.error(`  Password: ${seedPassword}`);
  if (!process.env.ADMIN_PASSWORD) {
    console.error("  CHANGE THIS PASSWORD ON FIRST LOGIN");
  }
  console.error("═══════════════════════════════════════════");
  console.error("");
}

export async function signup(
  creatorId: string | null,
  username: string,
  role: UserRole,
  password?: string
): Promise<{ username: string; temporaryPassword?: string; mustChangePassword: boolean }> {
  const normalized = username.trim().toLowerCase();
  const existing = await UserModel.findOne({ username: normalized });
  if (existing) {
    throw Object.assign(new Error("Username already exists"), { statusCode: 409 });
  }

  const isFirst = await isFirstUser();
  if (isFirst && role !== "ADMIN") {
    throw Object.assign(new Error("First user must be ADMIN"), { statusCode: 400 });
  }
  if (!isFirst && role === "ADMIN") {
    throw Object.assign(new Error("Cannot create ADMIN users via signup"), { statusCode: 400 });
  }

  const useCustomPassword = isFirst && !!password && password.length >= 6;
  const finalPassword = useCustomPassword ? password : generateTemporaryPassword();
  const hashed = await bcrypt.hash(finalPassword, SALT_ROUNDS);

  await UserModel.create({
    username: normalized,
    password: hashed,
    role: isFirst ? "ADMIN" : role,
    mustChangePassword: !useCustomPassword,
    isActive: true,
    ...(creatorId ? { createdBy: creatorId } : {}),
  });

  const result: { username: string; temporaryPassword?: string; mustChangePassword: boolean } = {
    username: normalized,
    mustChangePassword: !useCustomPassword,
  };
  if (!useCustomPassword) {
    result.temporaryPassword = finalPassword;
  }
  return result;
}

export async function signin(
  username: string,
  password: string
): Promise<{
  token: string;
  user: { id: string; username: string; role: UserRole; mustChangePassword: boolean };
}> {
  const normalized = username.trim().toLowerCase();
  const user = await UserModel.findOne({ username: normalized, isActive: true });
  if (!user) {
    throw Object.assign(new Error("Invalid username or password"), { statusCode: 401 });
  }

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    throw Object.assign(new Error("Invalid username or password"), { statusCode: 401 });
  }

  const token = signJwt(user);

  return {
    token,
    user: {
      id: user._id.toString(),
      username: user.username,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
    },
  };
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw Object.assign(new Error("User not found"), { statusCode: 404 });
  }

  const valid = await bcrypt.compare(currentPassword, user.password);
  if (!valid) {
    throw Object.assign(new Error("Current password is incorrect"), { statusCode: 401 });
  }

  if (newPassword.length < 6) {
    throw Object.assign(new Error("Password must be at least 6 characters"), { statusCode: 400 });
  }

  const hashed = await bcrypt.hash(newPassword, SALT_ROUNDS);
  user.password = hashed;
  user.mustChangePassword = false;
  await user.save();
}

export async function createAccessToken(userId: string): Promise<{ accessToken: string }> {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw Object.assign(new Error("User not found"), { statusCode: 404 });
  }

  const accessToken = generateAccessTokenValue();
  user.accessTokens.push(accessToken);
  await user.save();

  return { accessToken };
}

export async function revokeAccessToken(userId: string, accessToken: string): Promise<void> {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw Object.assign(new Error("User not found"), { statusCode: 404 });
  }

  user.accessTokens = user.accessTokens.filter((t) => t !== accessToken);
  await user.save();
}

export async function changeUserRole(
  targetUserId: string,
  newRole: UserRole
): Promise<{ id: string; username: string; role: UserRole }> {
  const user = await UserModel.findById(targetUserId);
  if (!user) {
    throw Object.assign(new Error("User not found"), { statusCode: 404 });
  }
  if (user.role === "ADMIN") {
    throw Object.assign(new Error("Cannot change role of ADMIN users"), { statusCode: 400 });
  }
  if (newRole === "ADMIN") {
    throw Object.assign(new Error("Cannot change role to ADMIN"), { statusCode: 400 });
  }

  user.role = newRole;
  await user.save();

  return { id: user._id.toString(), username: user.username, role: user.role };
}

export async function resetUserPassword(
  targetUserId: string
): Promise<{ username: string; temporaryPassword: string }> {
  const user = await UserModel.findById(targetUserId);
  if (!user) {
    throw Object.assign(new Error("User not found"), { statusCode: 404 });
  }

  const tempPassword = generateTemporaryPassword();
  const hashed = await bcrypt.hash(tempPassword, SALT_ROUNDS);

  user.password = hashed;
  user.mustChangePassword = true;
  await user.save();

  return { username: user.username, temporaryPassword: tempPassword };
}

export async function deleteUser(targetUserId: string): Promise<void> {
  const user = await UserModel.findById(targetUserId);
  if (!user) {
    throw Object.assign(new Error("User not found"), { statusCode: 404 });
  }
  if (user.role === "ADMIN") {
    throw Object.assign(new Error("Cannot delete ADMIN users"), { statusCode: 400 });
  }
  await UserModel.deleteOne({ _id: targetUserId });
}

export async function listUsers(): Promise<
  Array<{ id: string; username: string; role: UserRole; isActive: boolean; mustChangePassword: boolean; createdAt: Date }>
> {
  const users = await UserModel.find().sort({ createdAt: -1 }).select("-password -accessTokens");
  return users.map((u) => ({
    id: u._id.toString(),
    username: u.username,
    role: u.role,
    isActive: u.isActive,
    mustChangePassword: u.mustChangePassword,
    createdAt: u.createdAt,
  }));
}

export async function findUserByAccessToken(token: string): Promise<IUser | null> {
  if (!token.startsWith(TOKEN_PREFIX)) return null;
  return UserModel.findOne({ accessTokens: token, isActive: true });
}

export async function checkToken(
  token: string
): Promise<{ id: string; username: string; role: UserRole; expired: boolean }> {
  if (token.startsWith(TOKEN_PREFIX)) {
    const user = await findUserByAccessToken(token);
    if (!user) {
      return { id: "", username: "", role: "USER", expired: true };
    }
    return { id: user._id.toString(), username: user.username, role: user.role, expired: false };
  }

  try {
    const decoded = jwt.verify(token, authConfig.jwtSecret) as {
      sub: string;
      role: UserRole;
    };
    const user = await UserModel.findById(decoded.sub).select("username");
    return {
      id: user?._id?.toString() || decoded.sub,
      username: user?.username || "",
      role: decoded.role,
      expired: false,
    };
  } catch {
    const decoded = jwt.decode(token) as { sub?: string; role?: UserRole } | null;
    if (decoded?.sub) {
      const user = await UserModel.findById(decoded.sub).select("username");
      return {
        id: user?._id?.toString() || decoded.sub,
        username: user?.username || "",
        role: decoded.role || "USER",
        expired: true,
      };
    }
    return { id: "", username: "", role: "USER", expired: true };
  }
}
