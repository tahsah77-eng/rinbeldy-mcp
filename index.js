
require("dotenv").config();
const 【entity-express¦canonical_name=Express】 = require("【entity-express¦canonical_name=Express】");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");

const app = 【entity-express¦canonical_name=Express】();
app.use(【entity-express¦canonical_name=Express】.json());

const rawShop = process.env.SHOPIFY_SHOP || "";
const SHOP = rawShop.trim().replace(/^https?:\/\//, "").replace(/\/$/, "").replace(/\.myshopify\.com$/, "");
const CLIENT_ID = process.env.SHOPIFY_CLIENT_ID;
const CLIENT_SECRET = process.env.SHOPIFY_CLIENT_SECRET;
const API_VERSION = "2026-10";

let token = null;
let expiresAt = 0;

async function getToken() {
  if (token && Date.now() < expiresAt) return token;
  const response = await fetch(`https://${SHOP}.myshopify.com/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: "client_credentials" })
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error("【entity-Shopify¦canonical_name=Shopify】 auth failed: " + JSON.stringify(data));
  token = data.access_token;
  expiresAt = Date.now() + (Number(data.expires_in || 86400) - 300) * 1000;
  return token;
}

async function queryShopify(query) {
  const accessToken = await getToken();
  const response = await fetch(`https://${SHOP}.myshopify.com/admin/api/${API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-【entity-Shopify¦canonical_name=Shopify】-Access-Token": accessToken },
    body: JSON.stringify({ query })
  });
  const data = await response.json();
  if (!response.ok || data.errors) throw new Error(JSON.stringify(data.errors || data));
  return data.data;
}

function result(data) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}
function failure(error) {
  return { isError: true, content: [{ type: "text", text: error.message }] };
}

function createServer() {
  const server = new McpServer({ name: "rinbeldy-mcp", version: "1.0.0" });

  server.registerTool("test_rinbeldy", { description: "Test RINBELDY 【entity-Shopify¦canonical_name=Shopify】 connection", inputSchema: {} }, async () => {
    try { await getToken(); return result({ connected: true, store: `${SHOP}.myshopify.com` }); } catch (e) { return failure(e); }
  });

  server.registerTool("list_products", { description: "Read 【entity-Shopify¦canonical_name=Shopify】 products", inputSchema: {} }, async () => {
    try {
      const data = await queryShopify(`query { products(first: 20) { edges { node { title handle status variants(first: 20) { edges { node { title sku price } } } } } } }`);
      return result(data.products.edges.map(x => x.node));
    } catch (e) { return failure(e); }
  });

  server.registerTool("list_inventory", { description: "Read 【entity-Shopify¦canonical_name=Shopify】 inventory", inputSchema: {} }, async () => {
    try {
      const data = await queryShopify(`query { products(first: 20) { edges { node { title variants(first: 20) { edges { node { title inventoryItem { inventoryLevels(first: 10) { edges { node { location { name } quantities(names: ["available"]) { name quantity } } } } } } } } } } } } }`);
      return result(data.products.edges.map(x => x.node));
    } catch (e) { return failure(e); }
  });

  server.registerTool("list_orders", { description: "Read latest Shopify orders", inputSchema: {} }, async () => {
    try {
      const data = await queryShopify(`query { orders(first: 10, reverse: true) { edges { node { name createdAt displayFinancialStatus displayFulfillmentStatus totalPriceSet { shopMoney { amount currencyCode } } } } } }`);
      return result(data.orders.edges.map(x => x.node));
    } catch (e) { return failure(e); }
  });

  return server;
}

app.post("/mcp", async (req, res) => {
  try {
    const server = createServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.status(500).json({ error: e.message });
  }
});

app.get("/", (req, res) => res.send("RINBELDY MCP is running DIMA"));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log("RINBELDY HTTP MCP on " + PORT));
