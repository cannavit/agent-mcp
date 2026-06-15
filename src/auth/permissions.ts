import type { UserRole } from "../models/User.js";

export const ROLES = {
  ADMIN: "ADMIN" as UserRole,
  DEVELOPER: "DEVELOPER" as UserRole,
  USER: "USER" as UserRole,
} as const;

export const permissionMap: Record<string, UserRole[]> = {
  "auth:signup": ["ADMIN"],
  "auth:change-password": ["ADMIN", "DEVELOPER", "USER"],
  "auth:change-role": ["ADMIN"],
  "auth:reset-password": ["ADMIN"],
  "auth:signout": ["ADMIN", "DEVELOPER", "USER"],
  "auth:access-token": ["ADMIN", "DEVELOPER", "USER"],
};
