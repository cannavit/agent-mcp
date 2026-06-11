import type express from "express";

const unifiedAuth = (
  _req: express.Request,
  _res: express.Response,
  next: express.NextFunction,
) => {
  next();
};

const security = { unifiedAuth };

export default security;
