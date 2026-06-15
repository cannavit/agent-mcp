# Authentication Module

## Overview

Complete authentication system with JWT and access token support. Three roles: `ADMIN`, `DEVELOPER`, `USER`.

### First user
On first startup (empty DB), the server auto-seeds an admin user. Two ways to control it:

- **Via env vars** — set `ADMIN_USERNAME` / `ADMIN_PASSWORD` in `.env`
- **Via API** — `POST /auth/signup` with no auth creates the first ADMIN, optionally accepting a custom `password`

### Auto index cleanup
On startup, `UserModel.syncIndexes()` drops stale MongoDB indexes (e.g. a legacy `email` index) and ensures only the schema-defined `username` unique index exists.

---

## Roles

| Role | Description |
|------|-------------|
| `ADMIN` | Full access. Create users, change roles, reset passwords, manage access tokens. |
| `DEVELOPER` | Authenticate, change own password, manage own access tokens. |
| `USER` | Authenticate, change own password, manage own access tokens. |

---

## Auth Methods

### 1. JWT (Bearer Token)
- Header: `Authorization: Bearer <jwt-token>`
- JWT payload: `{ sub: <userId>, role: <role>, iat, exp }`
- Obtained via `POST /auth/signin`
- JWT is **stateless** — cannot be revoked server-side (use access tokens for revocable auth)

### 2. Access Token
- Format: `agenttask_<64-hex-chars>`
- Header: `Authorization: Bearer <access-token>`
- Created via `POST /auth/access-token` (requires JWT auth)
- Stored in the user document — can be revoked via `POST /auth/signout`
- Useful for long-running integrations (agent tasks, scripts, etc.)

---

## Endpoints

| Method | Path | Auth | Role |
|--------|------|------|------|
| POST | `/auth/signin` | No | Public |
| POST | `/auth/signup` | Optional (first) / JWT | Public (first) / ADMIN |
| POST | `/auth/change-password` | JWT / Access Token | Authenticated |
| GET | `/auth/token-check` | No | Public |
| GET | `/auth/users` | JWT | ADMIN |
| DELETE | `/auth/users/:id` | JWT | ADMIN |
| PUT | `/auth/change-role` | JWT | ADMIN |
| PUT | `/auth/reset-password` | JWT | ADMIN |
| POST | `/auth/signout` | JWT / Access Token | Authenticated |
| POST | `/auth/access-token` | JWT | Authenticated |

---

### `POST /auth/signin`
Public. Authenticate with username + password.

**Request:**
```json
{ "username": "string", "password": "string" }
```

**Response:**
```json
{
  "success": true,
  "data": {
    "token": "jwt-string",
    "user": { "id": "...", "username": "...", "role": "...", "mustChangePassword": true }
  }
}
```

If `mustChangePassword` is `true`, the user should be redirected to change their password.

---

### `POST /auth/signup`
Uses `optionalAuth` middleware: first user needs no auth, subsequent calls require ADMIN Bearer token.

#### First user (no auth required)
Creates the first ADMIN user. Optionally accepts a `password`; if omitted a temporary password is generated and returned.

**Request (with custom password):**
```json
{ "username": "admin", "password": "MiPassword123!" }
```
**Response:**
```json
{ "success": true, "data": { "username": "admin", "mustChangePassword": false } }
```

**Request (generated temp password):**
```json
{ "username": "admin" }
```
**Response:**
```json
{ "success": true, "data": { "username": "admin", "temporaryPassword": "a1b2c3d4", "mustChangePassword": true } }
```

#### Subsequent users (ADMIN only)
Requires `Authorization: Bearer <jwt>` with ADMIN role. Creates DEVELOPER or USER with a generated temporary password.

**Request:**
```json
{ "username": "dev1", "role": "DEVELOPER" }
```
**Response:**
```json
{ "success": true, "data": { "username": "dev1", "temporaryPassword": "e5f6g7h8", "mustChangePassword": true } }
```

---

### `POST /auth/change-password`
Authenticated (JWT or access token). Min 6 characters.

**Request:**
```json
{ "currentPassword": "string", "newPassword": "string (min 6 chars)" }
```

**Response:**
```json
{ "success": true, "data": { "message": "Password changed successfully" } }
```

---

### `DELETE /auth/users/:id`
**ADMIN only.** Permanently deletes a DEVELOPER or USER. ADMIN users cannot be deleted.

**Response:**
```json
{ "success": true, "data": { "message": "User deleted" } }
```

---

### `GET /auth/users`
**ADMIN only.** Returns all users (without passwords or access tokens).

**Response:**
```json
{
  "success": true,
  "data": [
    { "id": "...", "username": "admin", "role": "ADMIN", "isActive": true, "mustChangePassword": false, "createdAt": "..." },
    { "id": "...", "username": "dev1", "role": "DEVELOPER", "isActive": true, "mustChangePassword": false, "createdAt": "..." }
  ]
}
```

---

### `GET /auth/token-check`
Public. Validate a JWT or access token via query param or Authorization header. Returns `username`, `role`, and `expired`.

**Request (query param):**
```
GET /auth/token-check?token=eyJhbGciOiJIUzI1NiIs...
```

**Request (header):**
```
GET /auth/token-check
Authorization: Bearer <token>
```

**Response (valid):**
```json
{ "success": true, "data": { "username": "admin", "role": "ADMIN", "expired": false } }
```

**Response (expired/invalid):**
```json
{ "success": true, "data": { "username": "", "role": "USER", "expired": true } }
```

---

### `PUT /auth/change-role`
**ADMIN only.** Change the role of a DEVELOPER or USER. Cannot change ADMIN roles.

**Request:**
```json
{ "userId": "mongo-object-id", "role": "DEVELOPER" | "USER" }
```

**Response:**
```json
{
  "success": true,
  "data": { "id": "...", "username": "dev1", "role": "DEVELOPER" }
}
```

---

### `PUT /auth/reset-password`
**ADMIN only.** Generate a new temporary password for any user. The user must change it on next login.

**Request:**
```json
{ "userId": "mongo-object-id" }
```

**Response:**
```json
{
  "success": true,
  "data": { "username": "dev1", "temporaryPassword": "a1b2c3d4" }
}
```

---

### `POST /auth/signout`
Authenticated. If the current token is an access token, it is revoked from the user's document. JWT tokens are stateless and are not affected.

**Response:**
```json
{ "success": true, "data": { "message": "Signed out successfully" } }
```

---

### `POST /auth/access-token`
Authenticated (JWT required). Creates a new access token (`agenttask_<random>`).

**Response:**
```json
{ "success": true, "data": { "accessToken": "agenttask_<64-hex-chars>" } }
```

---

## File Structure

```
src/
├── auth/
│   ├── middleware.ts       # authenticate(), optionalAuth(), authorize()
│   ├── security.ts         # Re-exports middleware
│   └── permissions.ts      # Role constants & permission map
├── models/
│   └── User.ts             # Mongoose User model
├── routes/
│   └── auth.routes.ts      # Express routes for /auth/*
├── services/
│   └── auth.service.ts     # Business logic: signup, signin, changePassword,
│                           # changeUserRole, resetUserPassword, createAccessToken,
│                           # revokeAccessToken, seedAdminUser, isFirstUser,
│                           # findUserByAccessToken, signJwt
├── config/
│   └── env.ts              # authConfig: jwtSecret, jwtExpiresIn
├── mcp/
│   └── transport.ts        # Registers authRoutes
├── docs/
│   └── openapi.json        # Swagger docs for all auth endpoints
└── index.ts                # Calls seedAdminUser() on startup
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `JWT_SECRET` | `change-me-in-production` | Secret key for JWT signing |
| `JWT_EXPIRES_IN` | `24h` | JWT expiration duration |
| `ADMIN_USERNAME` | `admin` | Seed admin username (first startup) |
| `ADMIN_PASSWORD` | auto-generated random | Seed admin password. If set, `mustChangePassword` is `false` |

## Sequences

### First user self-registration
```
Client                        API                          DB
  │                            │                            │
  ├── POST /auth/signup ───────┤                            │
  │    {username, password?}    │                            │
  │                            ├── isFirstUser()? yes       │
  │                            ├── create ADMIN ────────────┤
  │◄── {username, tempPassword}                             │
  │    or {username, mustChange=false}                      │
  │                            │                            │
  ├── POST /auth/signin ───────┤                            │
  │    {username, password}    │                            │
  │                            ├── verify credentials       │
  │◄── {token, user} ──────────┤                            │
```

### Admin actions: change role / reset password
```
Admin                          API                          DB
  │                             │                            │
  ├── PUT /auth/change-role ────┤                            │
  │    {userId, role}           │                            │
  │    Authorization: Bearer .. │                            │
  │                             ├── verify ADMIN role        │
  │                             ├── update user role ────────┤
  │◄── {id, username, role} ─────┤                            │
  │                             │                            │
  ├── PUT /auth/reset-password ┤                            │
  │    {userId}                 │                            │
  │    Authorization: Bearer .. │                            │
  │                             ├── verify ADMIN role        │
  │                             ├── generate temp password   │
  │                             ├── hash + update ───────────┤
  │◄── {username, tempPassword}─┤                            │
```

### Admin → User creation
```
Admin                          API                          DB
  │                             │                            │
  ├── POST /auth/signin ────────┤                            │
  │                             ├── verify credentials       │
  │                             ├── return JWT ──────────────┤
  │◄────────────────────────────┤                            │
  │                             │                            │
  ├── POST /auth/signup ────────┤                            │
  │    {username, role}         │                            │
  │    Authorization: Bearer .. │                            │
  │                             ├── optionalAuth parses JWT  │
  │                             ├── verify ADMIN role        │
  │                             ├── generate temp password   │
  │                             ├── hash + store ────────────┤
  │◄── {username, tempPassword}─┤                            │
  │                             │                            │
  │  (shared securely with new user)                         │
  │                             │                            │
User                          API                          DB
  │                             │                            │
  ├── POST /auth/signin ────────┤                            │
  │    {username, tempPassword} │                            │
  │                             ├── verify + return JWT ─────┤
  │◄── {token, mustChange=true}─┤                            │
  │                             │                            │
  ├── POST /auth/change-pwd ────┤                            │
  │    {current, new}           │                            │
  │                             ├── update password ─────────┤
  │◄── {success} ───────────────┤                            │
```

## Testing with curl

```bash
# ── First user (no auth, custom password) ──
curl -X POST http://localhost:5010/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"MySecret123!"}'

# ── First user (no auth, generated password) ──
curl -X POST http://localhost:5010/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"username":"admin"}'

# ── Sign in ──
curl -X POST http://localhost:5010/auth/signin \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"<password>"}'

# ── Create user (ADMIN only) ──
curl -X POST http://localhost:5010/auth/signup \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <jwt>" \
  -d '{"username":"dev1","role":"DEVELOPER"}'

# ── Change password ──
curl -X POST http://localhost:5010/auth/change-password \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <jwt>" \
  -d '{"currentPassword":"old","newPassword":"new-secure-pass"}'

# ── List users (ADMIN only) ──
curl -X GET http://localhost:5010/auth/users \
  -H "Authorization: Bearer <jwt>"

# ── Delete user (ADMIN only) ──
curl -X DELETE http://localhost:5010/auth/users/<user-id> \
  -H "Authorization: Bearer <jwt>"

# ── Check token ──
curl -X GET 'http://localhost:5010/auth/token-check?token=<jwt-or-access-token>'
# or via header:
curl -X GET http://localhost:5010/auth/token-check \
  -H "Authorization: Bearer <token>"

# ── Change user role (ADMIN only) ──
curl -X PUT http://localhost:5010/auth/change-role \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <jwt>" \
  -d '{"userId":"<user-object-id>","role":"DEVELOPER"}'

# ── Reset user password (ADMIN only) ──
curl -X PUT http://localhost:5010/auth/reset-password \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <jwt>" \
  -d '{"userId":"<user-object-id>"}'

# ── Create access token ──
curl -X POST http://localhost:5010/auth/access-token \
  -H "Authorization: Bearer <jwt>"

# ── Sign out (revokes access token if used) ──
curl -X POST http://localhost:5010/auth/signout \
  -H "Authorization: Bearer <token>"

# ── Use access token ──
curl -X POST http://localhost:5010/auth/signout \
  -H "Authorization: Bearer agenttask_<hex>"
```

## Swagger UI

Available at `http://localhost:5010/api-docs` under the **Authentication** tag.
