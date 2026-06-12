Goal
Construir un servidor MCP (Model Context Protocol) completo con autenticación JWT, módulos expandibles, y migración de tools existentes desde otro proyecto (auth-integrations). El servidor debe usar Node.js + TypeScript, Express con Streamable HTTP, y JWT dual (usuarios via Authorization: Bearer + servicios internos via X-SERVICE-Secret).
Instructions
- Usar @modelcontextprotocol/sdk con Streamable HTTP transport
- La autenticación debe soportar dos modos: Authorization: Bearer <jwt> para usuarios y X-SERVICE-Secret: <token> para servicios internos
- Ambos tokens se verifican con AUTH_JWT_SECRET. El AUTH_SERVICES_SECRET es un JWT pre-firmado que los servicios pasan como bearer token en el header
- Usar vitest en lugar de jest (jest tuvo problemas con ESM)
- El servidor corre en puerto 5010
- AUTH_JWT_SECRET="test" (en .env) — aunque puede que el JWT real que usa el usuario esté firmado con un secreto diferente
- El archivo .env ya existe en el proyecto con las variables necesarias
Discoveries
- JWT del usuario: JWT_REPLACED_4 — este JWT tiene role: "admin", subscription: "BASIC", email cecilio.cannav@gmail.com
- El JWT del usuario fue generado por un servicio externo de auth, probablemente con un AUTH_JWT_SECRET diferente a "test"
- Cuando se intentó conectar al servidor MCP en localhost:5010, falló con "Invalid token: secret or public key must be provided" porque AUTH_JWT_SECRET no estaba disponible en el entorno (faltaba dotenv para cargar .env)
- Se agregó dotenv como dependencia y se importó import "dotenv/config" en src/config/index.ts
- El .env ya tiene AUTH_JWT_SECRET="test" — pero puede que necesite actualizarse al secreto real que usa el auth service externo
- El servidor MCP estaba corriendo (MCP Server running on http://localhost:5010) pero los módulos cargados eran solo sequential-thinking, memory, fetch, time — el TradingModule ya fue migrado pero la build no se había actualizado. Queda pendiente reiniciar el server para que incluya el TradingModule
Accomplished

- ✅ Proyecto inicializado con Node.js + TypeScript + ESM
- ✅ tsconfig.json, vitest.config.ts, .gitignore, .env.example configurados
- ✅ src/config/index.ts — env vars tipadas (host, port, auth, portfolioApi)
- ✅ src/auth/ — sistema de autenticación dual JWT (types, token.ts con verifyJWT/verifyServiceSecret, middleware.ts Express)
- ✅ src/modules/base.ts — clase abstracta Module para registro expandible de tools
- ✅ src/mcp/ — McpServer + transport Express con Streamable HTTP + authMiddleware
- ✅ Módulo sequential-thinking migrado desde reference server oficial
- ✅ Módulo memory migrado desde reference server oficial
- ✅ Módulo fetch reimplementado en TypeScript (desde Python)
- ✅ Módulo time reimplementado en TypeScript (desde Python)
- ✅ src/services/api.ts — buildServiceAuthHeaders() para llamadas salientes a API de portafolio
- ✅ src/modules/trading/ — 7 tools migradas desde auth-integrations/src/mcp: getPortfolioContext, getOrders, getMarketData, getSignalPool, openOrder, closeOrder, getAgentLLMInfo
- ✅ src/index.ts — entry point registrando todos los módulos
- ✅ 37 tests unitarios pasando con vitest
- ✅ Build con TypeScript sin errores
- ✅ Commit inicial 8a3322e + commit de migración d3d1906
- ❌ PENDIENTE: El servidor necesita ser reiniciado para que el TradingModule esté disponible y para que dotenv cargue las vars del .env
- ❌ PENDIENTE: Si AUTH_JWT_SECRET="test" no es el secreto real con el que se firmó el JWT del usuario, hay que actualizar el .env
- ❌ PENDIENTE: Probar la conexión real al MCP server con el JWT del usuario
Relevant files / directories
Configuración del proyecto:
- /Users/ceciliocannavaciuolo/Documents/workspace/AgentLLM-mcp/package.json
- /Users/ceciliocannavaciuolo/Documents/workspace/AgentLLM-mcp/tsconfig.json
- /Users/ceciliocannavaciuolo/Documents/workspace/AgentLLM-mcp/vitest.config.ts
- /Users/ceciliocannavaciuolo/Documents/workspace/AgentLLM-mcp/.env
- /Users/ceciliocannavaciuolo/Documents/workspace/AgentLLM-mcp/.env.example
Config:
- src/config/index.ts — host, port (5010), auth.jwtSecret, auth.serviceToken, portfolioApi.url
Auth:
- src/auth/types.ts — TokenPayload, ServicePayload, AuthResult
- src/auth/token.ts — verifyJWT(), verifyServiceSecret()
- src/auth/middleware.ts — Express middleware dual auth
- src/auth/__tests__/token.test.ts — 10 tests
- src/auth/__tests__/middleware.test.ts — 5 tests
MCP Core:
- src/mcp/server.ts — createMcpServer(), registra módulos
- src/mcp/transport.ts — Express + StreamableHTTPServerTransport + authMiddleware
Módulos base:
- src/modules/base.ts — clase abstracta Module
Módulos migrados (MCP reference servers):
- src/modules/sequential-thinking/ — SequentialThinkingServer (lib.ts, module.ts)
- src/modules/memory/ — KnowledgeGraphManager (lib.ts, module.ts)
- src/modules/fetch/ — Fetch URL + HTML→markdown (lib.ts, module.ts)
- src/modules/time/ — TimeServer con getCurrentTime + convertTime (lib.ts, index.ts)
Módulo Trading (migrado desde auth-integrations):
- src/modules/trading/portfolio.ts — getPortfolioContextForAgent()
- src/modules/trading/orders.ts — executeGetOrders()
- src/modules/trading/marketData.ts — executeGetMarketData()
- src/modules/trading/signalPool.ts — executeGetSignalPool()
- src/modules/trading/openOrder.ts — executeOpenOrder()
- src/modules/trading/closeOrder.ts — executeCloseOrder() + getOpenPositionsForPortfolio()
- src/modules/trading/AgentLLM.ts — getAgentLLMInfo() + parseAgentLLMSections()
- src/modules/trading/AgentLLM_CONTEXT.md — archivo de contexto local
- src/modules/trading/module.ts — TradingModule que registra las 7 tools
Servicios:
- src/services/api.ts — buildServiceAuthHeaders()
Entry point:
- src/index.ts — levanta Express + McpServer + registra todos los módulos