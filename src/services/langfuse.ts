import "dotenv/config";

const secretKey = process.env.LANGFUSE_SECRET_KEY;
const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
const baseUrl = process.env.LANGFUSE_HOST;

export const isEnabled = !!(secretKey && publicKey && baseUrl);

const noopGen = { end: () => {}, update: () => noopGen };
const noopSpan = { end: () => {}, update: () => noopSpan };
const noopTrace = { generation: () => noopGen, span: () => noopSpan, update: () => noopTrace };

const noopClient = {
  trace: () => noopTrace,
  flushAsync: () => Promise.resolve(),
  shutdownAsync: () => Promise.resolve(),
  shutdown: () => {},
};

let _client: any = noopClient;

if (isEnabled) {
  try {
    const { Langfuse } = await import("langfuse");
    _client = new Langfuse({
      secretKey,
      publicKey,
      baseUrl,
    });
    console.error("[Langfuse] Initialized — host:", baseUrl);
  } catch (err) {
    console.error("[Langfuse] Failed to initialize:", err);
  }
}

export const langfuse = _client;
export default langfuse;
