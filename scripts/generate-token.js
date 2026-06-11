#!/usr/bin/env node
import "dotenv/config";
import jwt from "jsonwebtoken";

const secret = process.env.AUTH_JWT_SECRET || "test";

const token = jwt.sign(
  {
    sub: "service",
    email: "service@internal",
    role: "service",
    subscription: "PREMIUM",
  },
  secret,
  { expiresIn: "7d" }
);

console.log("Service token (válido por 7 días):");
console.log(token);