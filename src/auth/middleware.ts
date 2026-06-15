import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { authConfig } from "../config/env.js";
import { findUserByAccessToken } from "../services/auth.service.js";
import type { UserRole } from "../models/User.js";

export interface AuthPayload {
  userId: string;
  role: UserRole;
  authMethod: "jwt" | "accessToken";
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthPayload;
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const parts = header.split(" ");
  if (parts.length !== 2 || parts[0] !== "Bearer") return null;
  return parts[1];
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw Object.assign(new Error("Authentication required"), { statusCode: 401 });
    }

    if (token.startsWith("agenttask_")) {
      const user = await findUserByAccessToken(token);
      if (!user) {
        throw Object.assign(new Error("Invalid access token"), { statusCode: 401 });
      }
      req.auth = { userId: user._id.toString(), role: user.role, authMethod: "accessToken" };
      next();
      return;
    }

    try {
      const decoded = jwt.verify(token, authConfig.jwtSecret) as {
        sub: string;
        role: UserRole;
      };
      req.auth = { userId: decoded.sub, role: decoded.role, authMethod: "jwt" };
      next();
    } catch {
      throw Object.assign(new Error("Invalid or expired token"), { statusCode: 401 });
    }
  } catch (err) {
    next(err);
  }
}

export function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    next();
    return;
  }

  if (token.startsWith("agenttask_")) {
    findUserByAccessToken(token)
      .then((user) => {
        if (user) {
          req.auth = { userId: user._id.toString(), role: user.role, authMethod: "accessToken" };
        }
        next();
      })
      .catch(() => next());
    return;
  }

  try {
    const decoded = jwt.verify(token, authConfig.jwtSecret) as {
      sub: string;
      role: UserRole;
    };
    req.auth = { userId: decoded.sub, role: decoded.role, authMethod: "jwt" };
  } catch {
  }
  next();
}

export function authorize(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(Object.assign(new Error("Authentication required"), { statusCode: 401 }));
      return;
    }
    if (roles.length > 0 && !roles.includes(req.auth.role)) {
      next(Object.assign(new Error("Insufficient permissions"), { statusCode: 403 }));
      return;
    }
    next();
  };
}
