# FoodFolio backend

One Lambda behind an HTTP API that turns a recipe link or a photo into structured Hebrew recipe data.

```
app ──POST /import──▶ HTTP API (throttled) ──▶ Lambda ──▶ model (structured output)
                                                 │
                                                 ├─ DynamoDB: daily caps (per install / IP / global)
                                                 └─ SSM: model API key
```

## Request / response

`POST /import` with header `X-Install-Id` (random per install, created by the app).

```json
{ "type": "url", "url": "https://…", "text": "<optional caption shared with the link>", "categories": ["קינוחים", "סלטים"] }
{ "type": "image", "image": "<base64 JPEG, ≤ 4 MB>", "categories": [] }
{ "type": "html", "url": "https://…", "html": "<page the phone fetched>", "text": "<optional>", "categories": [] }
{ "type": "text", "text": "<pasted recipe text>", "categories": [] }
```

`200 {"recipe": {title, servings, total_minutes, ingredients[{name, quantity, unit, department, estimated}], steps[], tags[], fridge_days, suggested_category}}`

`html` is used when a site refuses server requests (HTTP 403): the app downloads the page itself and sends it. `text` carries pasted captions.

Instagram and TikTok links (`social.py`): the server has no login on those sites, so it never relies on the post page. It combines the caption the app shared along with the link, the post caption from TikTok's public oEmbed endpoint or Instagram's public embed page, and only when both are empty the page's preview tags. If nothing readable is found it answers `caption_needed` so the app can ask the person to paste the caption. Private accounts cannot be read.

`POST /import-pdf` takes `{pdf: <base64, ≤ 4.4 MB>, categories[]}` and returns `{recipes: [...]}`. FoodFolio's own shared PDFs hold each recipe's data in a hidden `#FFREC1#<base64 JSON>#FFEND#` block (white text, see `util/recipeBook.js`), so they come back exactly as saved with no model call. Any other PDF's text goes to the model and yields one recipe. Scanned PDFs have no text layer; import a photo of them instead.

`POST /substitute` takes `{ingredient, quantity, unit, recipe_title, other_ingredients[]}` and returns `{options: [{name, quantity, unit, note}]}` (at most 3, sized for the recipe amount).

`POST /nutrition` takes `{recipe_title?, servings, ingredients: [{name, quantity, unit}]}` (1-60 ingredients) and returns `{nutrition: {servings, total, per_serving}}`, each holding `{calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g, sat_fat_g, sodium_mg}`. The model estimates edible grams and nutrients per ingredient; the server sums them, so values are estimates, not nutrition advice.

Errors are `{"error": {"code", "message"}}`: `bad_request` 400, `rate_limited` 429, `not_a_recipe` 422,
`caption_needed` 422,
`fetch_failed` 502, `upstream_error` 502, `internal_error` 500.
`unit` and `department` are always values the app already knows (`src/foodfolio/schemas.py`).

## Layout

| File | Job |
|---|---|
| `handler.py` | Lambda entry: routing, validation, error mapping, logging |
| `service.py` | The use case, plus code-side clean-up of model output |
| `fetch.py` | SSRF-safe page, JSON and short-link download |
| `pdf.py` | Recipes from shared PDFs (`pypdf`) |
| `social.py` | Instagram and TikTok captions from public preview endpoints |
| `extract.py` | HTML → JSON-LD recipe, or preview tags plus visible text (no per-site scrapers) |
| `llm.py`, `prompts.py` | The only code that knows about the model |
| `ratelimit.py` | Daily caps in DynamoDB, and giving a call's quota back when our side failed |
| `budget.py` | The request's remaining time, so the page fetch, model call and retry fit in the Lambda's 27 s |
| `schemas.py`, `config.py`, `errors.py` | Shapes, settings, HTTP errors |

## Security model

- **Untrusted URLs:** http(s) only, ports 80/443, every hop (including redirects) must resolve to public
  addresses, size and time capped. Each hop resolves the host once and connects to exactly the addresses it
  checked (the socket is pinned, TLS still verifies the certificate against the host name), so DNS rebinding
  cannot swap in a private address between the check and the connection. The Lambda runtime API and metadata
  endpoints are unreachable. Malformed links are a 400.
- **Untrusted page text:** wrapped in a delimiter the page cannot close, even by nesting or odd casing (the
  delimiter is stripped repeatedly until none is left); the model has no tools and can only return a
  schema-bound recipe, so injected instructions have nothing to act on. Output is validated and clamped,
  including dietary tags the ingredients contradict (a "vegan" cheese cake loses its tag).
- **Hostile files:** a PDF is read with tighter pypdf decompression limits than its defaults, a page, text and
  time cap, and any failure inside pypdf is the same "could not be read" answer. JSON-LD is found with a
  single linear scan, never a backtracking regex.
- **Abuse and cost:** per-install, per-IP and global daily caps are checked *before* any model call, on top of
  API throttling (HTTP API: 5 requests/s, burst 10), the Lambda timeout (27 s), an output-token cap and an AWS
  Budget alert. The global cap is the hard ceiling on daily spend.
- **Time budget:** the model call and its single retry share what is left of the 27 s (`budget.py`), never
  more; the SDK's own retries are off. If the model host fails (timeout, 5xx, 429, bad key) the person's
  daily quota is given back. A refusal or truncated answer is not refunded, because that call was paid for.
- **Secrets:** the API key lives in SSM Parameter Store, never in the template or the app.
- **Privacy:** requests are sent with `store=false`; logs hold outcome, type, host and timing only, never recipe
  text, full URLs or images.
- **Known limit:** the install id can be forged, so the per-IP and global caps are what actually bound abuse.
  Stronger identity (Play Integrity / App Attest) is the next step if the app grows.

## Cost

`gpt-6-luna` is listed at $0.10 / 1M input and $0.50 / 1M output tokens (flex and batch are 50%). A typical import
is a few thousand input tokens and ~1.5k output tokens, so well under $0.002 per recipe. At the global cap of
1,500 imports/day the model bill tops out around a few dollars a day, and Lambda, HTTP API and DynamoDB add cents.

## Develop

The Lambda runs Python 3.13 (`template.yaml`); the code and tests also run on 3.12.

```bash
cd Backend
pip install -e ".[dev]"
ruff check . && pytest
```

Dependencies are pinned once, in `src/requirements.txt` (what `sam build` installs); `pyproject.toml` reads
that file, so there is nothing to keep in sync.

### Run the API locally

```bash
python dev_server.py          # this computer only: http://127.0.0.1:8787
python dev_server.py --lan    # also reachable from a phone on your Wi-Fi: http://<pc-ip>:8787
```

It reads `OPENAI_API_KEY` (or `LLM_API_KEY`) from the environment or `../.env`, and applies no daily caps. It
listens on 127.0.0.1 unless you pass `--lan`; with `--lan` every device on the network can use your model key,
so do that only on a network you trust.

## Deploy

```bash
aws ssm put-parameter --name /foodfolio/llm-api-key --type SecureString --value "<key>"
sam build
sam deploy --guided --parameter-overrides AlertEmail=you@example.com
```

Then set `EXPO_PUBLIC_API_URL` to the `ApiUrl` output for the app build.

Template parameters: `LlmModel`, `LlmBaseUrl` (any OpenAI-compatible endpoint, e.g. Bedrock's), `LlmApiKeyParam`,
`AlertEmail`, `MonthlyBudgetUsd`, `ReservedConcurrency`.

Environment variables the code reads that the template does not expose as parameters (set them under
`Globals.Function.Environment.Variables`): `LIMIT_PER_INSTALL` / `LIMIT_PER_IP` / `LIMIT_GLOBAL` (the template
fixes them at 15 / 40 / 1500 per UTC day), `LLM_REASONING_EFFORT` (default `low`), `LLM_SERVICE_TIER`,
`MAX_PAGE_CHARS`, `FETCH_TIMEOUT_S`, `FETCH_MAX_BYTES`, `MAX_IMAGE_BYTES`.

> The template and model call have not been deployed or run against the live API yet; the unit tests use fakes.

## Model host: OpenAI directly vs Bedrock

The code talks to any OpenAI-compatible Responses endpoint, so switching is configuration only.

| | OpenAI directly (default) | Amazon Bedrock (`bedrock-runtime`) |
|---|---|---|
| Model id | `gpt-6-luna` (check with the models list before the first deploy) | `global.openai.gpt-5.6-luna` |
| Price per 1M tokens | $0.10 in / $0.50 out, Flex tier at 50% | $0.20 in / $1.20 out (global profile) |
| Auth | API key in SSM | Bedrock API key in SSM (IAM-only auth is not documented for this endpoint) |
| Where it runs | OpenAI's US infrastructure by default | Global cross-region inference, so no residency benefit |
| Extras | Flex and batch tiers, EU data residency option | One AWS bill and CloudTrail, Guardrails |

To switch: set `LLM_BASE_URL=https://bedrock-runtime.<region>.amazonaws.com/openai/v1`, `LlmModel=global.openai.gpt-5.6-luna`
and store a Bedrock API key as the SSM parameter. No code change.

## Region

Recommended: `il-central-1` (Tel Aviv), because the Lambda fetches recipe pages and some Israeli sites block foreign IPs.
Fallback: `eu-central-1` (Frankfurt). Confirm Lambda, API Gateway, DynamoDB and SSM are available in the chosen region
with a first `sam deploy`; the template itself is region-independent.
