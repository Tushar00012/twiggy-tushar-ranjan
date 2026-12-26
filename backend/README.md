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
| POST | `/api/eval/token` | Create a test user (already verified), returns `{token}` |
| POST | `/api/auth/check-email` | Check an email before signup: format, throwaway domain, typo hint, can receive mail |
| POST | `/api/auth/signup` | Create an account; returns `202` and emails a 6-digit code |
| POST | `/api/auth/verify` | Confirm the code, returns `{token}` |
| POST | `/api/auth/resend-code` | Send a new code (30 s cooldown, 5 per hour) |
| POST | `/api/auth/login` | Log in; an unverified account gets `403 email_not_verified` and a fresh code |
| GET / PUT | `/api/me/profile` | Read or update name, diet, allergens, budget, city, address |
| GET | `/api/restaurants` | Search: `cuisine`, `query`, `veg_only`, `max_price`, `min_rating`, `max_eta_minutes`, `spice_min`, `spice_max` |
| GET | `/api/restaurants/{id}/menu` | Menu, each dish marked allowed or blocked with reasons |
| GET | `/api/suggestions` | Dish ideas for the user's local time of day and current weather |
| GET | `/api/me/usual` | The user's usual order from past orders, re-checked for safety |
| GET | `/api/cart` | View cart |
| POST | `/api/cart/items` | Add `{dish_id, quantity}` |
| PUT | `/api/cart/items/{dish_id}` | Set quantity (0 removes) |
| DELETE | `/api/cart/items/{dish_id}` | Remove |
| POST | `/api/orders/preview` | Bill + `confirmation_id`, valid 10 minutes |
| POST | `/api/orders` | Place with `{confirmation_id, high_value_ack}` |
| GET | `/api/orders` | Order history (`limit`, default 20), with item lists and delivered time |
| GET | `/api/orders/{id}` | Track |
| POST | `/api/orders/{id}/cancel` | Cancel before out for delivery |
| GET | `/api/orders/{id}/stream` | Live status (SSE). Token in header or `?token=` |

## MCP server

Endpoint: `POST /mcp` (Streamable HTTP, stateless, JSON responses). Every request needs `Authorization: Bearer <token>` from `/api/eval/token` or `/api/auth/login`; without it the server answers `401`.

| Tool | Input | Notes |
|---|---|---|
| `search_restaurants` | `cuisine`, `query`, `veg_only`, `max_price`, `min_rating`, `max_eta_minutes`, `spice_min`, `spice_max`, `limit` | Only dishes safe for the user; unsafe matches listed in `blocked_matches` |
| `get_menu` | `restaurant_id` | Every dish marked allowed or blocked with reasons |
| `get_suggestions` | | Ideas for the user's local time of day and weather, already safe for them |
| `get_usual_order` | | The usual restaurant and dishes from past orders; unsafe dishes come back `allowed: false` with reasons |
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

## Deploy (Vercel)

1. Push the repo to GitHub.
2. Vercel → **Add New → Project** → import the repo → **Root Directory**: `backend`. The framework preset is detected as FastAPI and the app is found at `app/main.py`.
3. Environment variables:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | Supabase **Transaction pooler** connection string (port 6543) |
   | `JWT_SECRET` | Long random string |
   | `SMTP_USER` | Gmail address that sends verification codes |
   | `SMTP_PASSWORD` | 16-letter Gmail app password (myaccount.google.com/apppasswords) |
   | `CORS_ORIGINS` | Optional: only needed for browser pages that call this API directly. Genie calls it from its server |

4. **Deploy**. The MCP endpoint is `https://<project>.vercel.app/mcp`.

On Vercel (detected through the `VERCEL` environment variable) the app uses no connection pool and does not start the background simulator loop; orders advance when they are read (see below). `vercel.json` allows up to 300 s per request and keeps tests out of the bundle.

Any always-on host also works: the `Procfile` starts `uvicorn` with the background simulator loop.

## Email verification

Signup checks the email (format, throwaway domains, typo hint, and whether the domain can receive mail; set `EMAIL_DOMAIN_CHECK=false` to skip the mail lookup), saves the account as unverified and emails a 6-digit code. Codes last 10 minutes and allow 5 tries; a new one can be sent after 30 seconds, at most 5 per hour. Codes are stored hashed.

Mail goes through Gmail SMTP (port 465, falling back to 587). Without `SMTP_USER`/`SMTP_PASSWORD`, codes are printed in the server log on your own machine; on Vercel signup answers `503 email_unavailable` instead. Accounts created before verification existed are treated as verified.

## Suggestions

`/api/suggestions` and the `get_suggestions` tool pick up to 4 dishes from open restaurants in the user's city that fit the meal slot for Indian time (breakfast, lunch, snacks, dinner, late night) and the current weather from Open-Meteo (rain, hot, cold). Every pick passes the diet, allergen and budget checks. Weather is cached for 20 minutes per area and skipped if Open-Meteo doesn't answer within 3 seconds. Set `WEATHER_ENABLED=false` to use time of day only.

## Usual order

`/api/me/usual` and the `get_usual_order` tool look at the user's last 20 non-cancelled orders from restaurants in their current city. The usual restaurant is the most ordered (ties go to the most recent); its usual dishes are those in at least half of the orders there, with the most common quantity (or the latest order if none qualify). Each dish is re-checked against the current diet, allergens and opening status, with today's price. The response includes `prompt` ("Your usual from X?" or "Same as last time from X?"), the total, ETA, `over_budget`, and a `note` telling an agent how to reorder. Nothing extra is stored.

## Order simulator

Each order moves one step every `SIM_TICK_SECONDS` (default 15):
PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. Cancelled orders stop.

Status is a function of time, so it is updated in two ways that give the same result:

- **On read:** tracking, streaming or cancelling an order first applies every step that is due, with each event time-stamped when it was due. This is what drives orders on serverless hosts.
- **Background loop:** on an always-on server, a loop applies due steps every tick, so the log shows progress live. Set `SIMULATOR_ENABLED=false` to turn it off.

The live stream (`/api/orders/{id}/stream`) closes after `STREAM_MAX_SECONDS` (default 240) with a `reconnect` event; browsers reconnect automatically after 2 seconds.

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
├── main.py           FastAPI app, error handling, schema check, simulator start-up
├── config.py         settings from .env
├── auth.py           password hashing, JWT tokens, bearer check
├── accounts.py       signup, login, eval users, profile updates
├── email_check.py    is this email real? (format, throwaway list, typo hint, mail records)
├── verification.py   6-digit email codes: issue, check, limits
├── mailer.py         sends codes through Gmail SMTP (or prints them locally)
├── suggestions.py    ideas for the time of day and weather
├── usuals.py         the user's usual order from past orders
├── simulator.py      order status simulator (background loop + catch-up on read)
├── clock.py          current UTC time
├── mcp_server.py     MCP server: 10 tools at /mcp with bearer auth
├── api/              REST routes
├── constants.py      diets, statuses, limits, city centres
├── policy.py         safety rules: diet, allergens, closed restaurants, ₹2,000 limit, injected text, confirmation checks
├── eta.py            delivery ETA (prep time + distance at 20 km/h)
├── schemas.py        typed inputs and outputs
├── commerce/
│   ├── catalog.py    search, menu, safe alternatives
│   ├── cart.py       add, set quantity, view
│   ├── orders.py     preview, place, track, cancel, history
│   └── errors.py     error codes
└── db/
    ├── models.py     tables
    ├── session.py    async engine and sessions
    ├── migrate.py    creates tables and adds new columns at start-up
    └── seed.py       dataset loader
tests/
```
