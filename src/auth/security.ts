import mongoose from 'mongoose';
import express from 'express';
import { createSecurityModule } from '@tredops/security';

import type { SecurityModule } from '@tredops/security';
import { getRedisClient } from '../common/redis.js';
import config from '../config/index.js';
import { permissionMap } from './permissions.js';

const _security: SecurityModule = createSecurityModule({
  mongoose,
  redis: (() => {
    try {
      const r = getRedisClient();
      if (!r) return undefined;
      return r as { incr(key: string): Promise<number>; expire(key: string, seconds: number): Promise<number> };
    } catch {
      return undefined;
    }
  })(),
  config: {
    jwt: {
      secret: config.jwt.secret,
      expiresIn: config.jwt.expiresIn,
    },
    accessToken: {
      encryptionSecret: config.accessToken.encryptionSecret,
      showApiCreateAccessToken: true,
    },
  },
  permissionMap,
});

// Bridge: MCP SDK reads `req.auth` to populate `extra.authInfo.rawToken` in tool handlers.
// `unifiedAuth` from @tredops/security only sets `req.user`/`req.authMethod`, never `req.auth`.
// We wrap it so every route using security.unifiedAuth also propagates the raw token.
const originalUnifiedAuth = _security.unifiedAuth.bind(_security);
const unifiedAuth: typeof originalUnifiedAuth = ((
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) => {
  originalUnifiedAuth(req, res, (err?: any) => {
    if (err) return next(err);
    const auth = req.headers.authorization;
    if (auth?.startsWith("Bearer ")) {
      (req as any).auth = { rawToken: auth.slice(7) };
    }
    next();
  });
}) as any;

const security = { ..._security, unifiedAuth };

export default security;
