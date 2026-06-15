import { Router, Request, Response, NextFunction } from "express";
import {
  signup,
  signin,
  changePassword,
  createAccessToken,
  revokeAccessToken,
  changeUserRole,
  resetUserPassword,
  isFirstUser,
  checkToken,
  listUsers,
  deleteUser,
} from "../services/auth.service.js";
import { authenticate, authorize, optionalAuth } from "../auth/middleware.js";

const router = Router();

async function handleSignup(req: Request, res: Response, next: NextFunction) {
  try {
    const { username, password } = req.body;
    if (!username) {
      res.status(400).json({ success: false, error: "username is required" });
      return;
    }

    const isFirst = await isFirstUser();
    if (isFirst) {
      const result = await signup(null, username, "ADMIN", password);
      res.status(201).json({ success: true, data: result });
      return;
    }

    if (!req.auth || req.auth.role !== "ADMIN") {
      res.status(403).json({ success: false, error: "ADMIN role required to create users" });
      return;
    }

    const { role } = req.body;
    if (!role) {
      res.status(400).json({ success: false, error: "role is required" });
      return;
    }
    if (!["DEVELOPER", "USER"].includes(role)) {
      res.status(400).json({ success: false, error: "role must be DEVELOPER or USER" });
      return;
    }
    const result = await signup(req.auth.userId, username, role);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleSignin(req: Request, res: Response, next: NextFunction) {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      res.status(400).json({ success: false, error: "username and password are required" });
      return;
    }
    const result = await signin(username, password);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleChangePassword(req: Request, res: Response, next: NextFunction) {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      res.status(400).json({ success: false, error: "currentPassword and newPassword are required" });
      return;
    }
    await changePassword(req.auth!.userId, currentPassword, newPassword);
    res.json({ success: true, data: { message: "Password changed successfully" } });
  } catch (err) {
    next(err);
  }
}

async function handleSignout(req: Request, res: Response, next: NextFunction) {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (token && token.startsWith("agenttask_")) {
      await revokeAccessToken(req.auth!.userId, token);
    }
    res.json({ success: true, data: { message: "Signed out successfully" } });
  } catch (err) {
    next(err);
  }
}

async function handleCreateAccessToken(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await createAccessToken(req.auth!.userId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleChangeRole(req: Request, res: Response, next: NextFunction) {
  try {
    const { userId, role } = req.body;
    if (!userId || !role) {
      res.status(400).json({ success: false, error: "userId and role are required" });
      return;
    }
    if (!["DEVELOPER", "USER"].includes(role)) {
      res.status(400).json({ success: false, error: "role must be DEVELOPER or USER" });
      return;
    }
    const result = await changeUserRole(userId, role);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleResetPassword(req: Request, res: Response, next: NextFunction) {
  try {
    const { userId } = req.body;
    if (!userId) {
      res.status(400).json({ success: false, error: "userId is required" });
      return;
    }
    const result = await resetUserPassword(userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleDeleteUser(req: Request, res: Response, next: NextFunction) {
  try {
    await deleteUser(req.params.id as string);
    res.json({ success: true, data: { message: "User deleted" } });
  } catch (err) {
    next(err);
  }
}

async function handleListUsers(_req: Request, res: Response, next: NextFunction) {
  try {
    const users = await listUsers();
    res.json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
}

async function handleTokenCheck(req: Request, res: Response, next: NextFunction) {
  try {
    const token = (req.query.token as string) || req.headers.authorization?.split(" ")[1];
    if (!token) {
      res.status(400).json({ success: false, error: "token is required (query param or Authorization header)" });
      return;
    }
    const result = await checkToken(token);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

router.get("/auth/token-check", handleTokenCheck);
router.get("/auth/users", authenticate, authorize("ADMIN"), handleListUsers);
router.delete("/auth/users/:id", authenticate, authorize("ADMIN"), handleDeleteUser);
router.post("/auth/signup", optionalAuth, handleSignup);
router.post("/auth/signin", handleSignin);
router.post("/auth/change-password", authenticate, handleChangePassword);
router.put("/auth/change-role", authenticate, authorize("ADMIN"), handleChangeRole);
router.put("/auth/reset-password", authenticate, authorize("ADMIN"), handleResetPassword);
router.post("/auth/signout", authenticate, handleSignout);
router.post("/auth/access-token", authenticate, handleCreateAccessToken);

export default router;
