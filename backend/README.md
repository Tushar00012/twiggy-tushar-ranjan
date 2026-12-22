# Twiggy backend

FastAPI service for the Twiggy Commerce API and MCP server, backed by Postgres on Supabase.

## Setup

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Set `DATABASE_URL` in `.env` to your Supabase connection string (Project Settings → Database → Session pooler, port 5432).

## Seed the database

```bash
python -m app.db.seed
```

Creates the tables and loads 120 restaurants and 3,000 dishes from `../data`. Safe to run again.

## Run

```bash
uvicorn app.main:app --reload
```

- `GET /health` → service is up
- `GET /health/db` → restaurant and dish counts
- `GET /docs` → interactive API docs

## Get a test token

```bash
curl -X POST http://localhost:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
```

Returns `{"token": "..."}`. Send it as `Authorization: Bearer <token>`. Allowed diets: `veg`, `jain`, `eggetarian`, `nonveg`. Cities: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune. A test user's delivery address is the city centre.

## API

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/eval/token` | Create a test user, returns `{token}` |
| POST | `/api/auth/signup` | Create an account |
| POST | `/api/auth/login` | Log in |
| GET / PUT | `/api/me/profile` | Read or update diet, allergens, budget, address |
| GET | `/api/restaurants` | Search: `cuisine`, `query`, `veg_only`, `max_price`, `min_rating`, `max_eta_minutes`, `spice_min`, `spice_max` |
| GET | `/api/restaurants/{id}/menu` | Menu, each dish marked allowed or blocked with reasons |
| GET | `/api/cart` | View cart |
| POST | `/api/cart/items` | Add `{dish_id, quantity}` |
| PUT | `/api/cart/items/{dish_id}` | Set quantity (0 removes) |
| DELETE | `/api/cart/items/{dish_id}` | Remove |
| POST | `/api/orders/preview` | Bill + `confirmation_id`, valid 10 minutes |
| POST | `/api/orders` | Place with `{confirmation_id, high_value_ack}` |
| GET | `/api/orders/{id}` | Track |
| POST | `/api/orders/{id}/cancel` | Cancel before out for delivery |
| GET | `/api/orders/{id}/stream` | Live status (SSE). Token in header or `?token=` |

## MCP server

Endpoint: `POST /mcp` (Streamable HTTP, stateless, JSON responses). Every request needs `Authorization: Bearer <token>` from `/api/eval/token` or `/api/auth/login`; without it the server answers `401`.

| Tool | Input | Notes |
|---|---|---|
| `search_restaurants` | `cuisine`, `query`, `veg_only`, `max_price`, `min_rating`, `max_eta_minutes`, `spice_min`, `spice_max`, `limit` | Only dishes safe for the user; unsafe matches listed in `blocked_matches` |
| `get_menu` | `restaurant_id` | Every dish marked allowed or blocked with reasons |
| `add_to_cart` | `dish_id`, `quantity`, `mode` (`add` / `set`) | Unsafe dishes come back `blocked` with alternatives; `set` 0 removes |
| `view_cart` | | Items, subtotal, ETA, budget, high-value flag |
| `preview_order` | | Bill + `confirmation_id`, valid 10 minutes |
| `place_order` | `confirmation_id`, `high_value_ack` | Fails without a valid, unexpired, unused id for the current cart; above ₹2,000 also needs `high_value_ack=true` |
| `track_order` | `order_id` | Status and history |
| `cancel_order` | `order_id` | Before out for delivery only |

All tools have typed input and output schemas. Errors come back as tool errors with a JSON body, for example `{"error": "confirmation_invalid", "details": {"reason": "expired"}}`.

### MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

Transport **Streamable HTTP**, URL `http://127.0.0.1:8000/mcp`, add header `Authorization` = `Bearer <token>`, then **Connect** → **Tools** → **List Tools**.

Command line:

```bash
npx @modelcontextprotocol/inspector --cli http://127.0.0.1:8000/mcp --transport http \
  --header "Authorization: Bearer <token>" --method tools/list
```

### Claude Desktop

Add to `claude_desktop_config.json` (Settings → Developer → Edit Config), then restart Claude Desktop:

```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://<your-backend>/mcp", "--header", "Authorization:Bearer ${TWIGGY_TOKEN}"],
      "env": { "TWIGGY_TOKEN": "<token>" }
    }
  }
}
```

### Cursor

`~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://<your-backend>/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

## Deploy (Railway)

1. New project → Deploy from GitHub repo → set **Root Directory** to `backend`.
2. Variables: `DATABASE_URL` (Supabase session pooler), `JWT_SECRET` (long random string), `CORS_ORIGINS` (your Genie URL).
3. Railway runs the `Procfile` and gives a public `https://…up.railway.app` URL. The MCP endpoint is that URL plus `/mcp`.

The order simulator runs inside the web process, so keep a single instance.

## Order simulator

Runs inside the app and moves each order one step every `SIM_TICK_SECONDS` (default 15):
PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. Cancelled orders stop. Set `SIMULATOR_ENABLED=false` to turn it off.

## Test

```bash
pytest
```

Rule tests run on their own. Database tests need a separate, disposable Postgres database (never the production one), because they create and delete test users:

```bash
TEST_DATABASE_URL=postgresql://postgres:<password>@localhost:5432/twiggy_test pytest
```

Without `TEST_DATABASE_URL`, the database tests are skipped.

## Layout

```
app/
├── main.py           FastAPI app, error handling, simulator start-up
├── config.py         settings from .env
├── auth.py           password hashing, JWT tokens, bearer check
├── accounts.py       signup, login, eval users, profile updates
├── simulator.py      order status simulator
├── mcp_server.py     MCP server: 8 tools at /mcp with bearer auth
├── api/              REST routes
├── constants.py      diets, statuses, limits, city centres
├── policy.py         safety rules: diet, allergens, closed restaurants, ₹2,000 limit, injected text, confirmation checks
├── eta.py            delivery ETA (prep time + distance at 20 km/h)
├── schemas.py        typed inputs and outputs
├── commerce/
│   ├── catalog.py    search, menu, safe alternatives
│   ├── cart.py       add, set quantity, view
│   ├── orders.py     preview, place, track, cancel
│   └── errors.py     error codes
└── db/
    ├── models.py     tables
    ├── session.py    async engine and sessions
    └── seed.py       dataset loader
tests/
```
