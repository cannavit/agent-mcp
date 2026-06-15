import { authenticate, optionalAuth } from "./middleware.js";

const security = { authenticate, optionalAuth, unifiedAuth: authenticate };

export default security;
