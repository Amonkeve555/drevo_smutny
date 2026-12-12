# Local AI connection — OpenRouter and compatible APIs

Implemented 2026-12-12 as an optional fictional-data development adapter. This is not the production AI/authorization milestone. Initial implementation used only fake providers. A developer-configured local connection was subsequently verified on 2026-12-12 with one successful real OpenRouter request using fictional data; no key or model value was recorded in documentation. Automated tests continue to use injected fake fetchers or browser route mocks.

## Configure locally

1. Copy `.env.example` to ignored `.env.local` locally. Never paste an API key into chat, source code, fixtures, or a browser form.
2. Set `BUSINESS_HUB_AI_DEMO_ENABLED=true`, `BUSINESS_HUB_AI_PROVIDER=openrouter`, `BUSINESS_HUB_AI_API_KEY` and `BUSINESS_HUB_AI_MODEL` using your provider account. Select a model currently available to that account; no model is assumed or chosen automatically.
3. For another Chat Completions-compatible service, use `BUSINESS_HUB_AI_PROVIDER=compatible` and set `BUSINESS_HUB_AI_BASE_URL` to its HTTPS API base (for example the service's `/v1` URL, without `/chat/completions`). This does not support arbitrary native provider protocols; those require an adapter.
4. Restart `npm run dev`. Open `/settings/ai` from Settings or the assistant/inbox's “Připojení AI” link. The test button performs a real, potentially billable request only when enabled.
5. In the global assistant explicitly switch from rules to API mode. In the inbox use “Navrhnout přes AI,” inspect the returned suggestion, then choose “Použít návrh” if appropriate. It remains an unapproved draft.

OpenRouter's documented Chat Completions endpoint accepts bearer authentication and a messages/model payload. The adapter follows that interface and uses a separate server-only provider configuration. [OpenRouter API reference](https://openrouter.ai/docs/api/reference/overview), [chat completion endpoint](https://openrouter.ai/docs/api/reference/chat-completion).

## Data and execution boundary

The server accepts only a question (chat) or an allowlisted fixture mail ID (reply generation). Provider context comes from the server's original fictional fixtures, not from browser storage, modified mail bodies, internal notes, or a real mailbox. The user's typed question is sent to the configured provider, so questions must also remain fictional and free of secrets. API chat is a single-question demo with fixture context; it does not yet send conversation history or perform authorized live-company retrieval.

The assistant UI labels API responses separately from rule-based simulation. AI output is rendered as text and cannot trigger tools, approve replies, send email, create supplier orders, or search the web. Applying a suggestion changes only a local draft; explicit simulated reply approval remains separate. Editing an approved draft invalidates its demo approval.

Limits: 2,000 question characters, 8 KiB request body, 600 requested output tokens, 15-second provider timeout, and six accepted requests per minute per development server process. Provider failures produce generic client errors without forwarding response bodies or credentials. Configure account-side spend controls too; these local limits are not a production billing guarantee.

The adapter uses only HTTPS endpoints configured by the developer, rejects redirects, and never accepts a client-supplied key, model, base URL, context, or tool list. Status responses expose readiness/provider only, never secrets.

## Hosted safety gate

Live calls require development mode, the explicit enable flag, valid server configuration, a loopback request hostname and a same-origin JSON POST. `NODE_ENV=production` hard-disables live calls regardless of the flag. The hosted demo still supports local rule-based chat and preset drafts.

This guard is a convenience for local development, not authentication. Do not expose the development server through a public tunnel or remove the production gate to enable hosted AI. Hosted operation requires authenticated tenant-scoped requests, durable rate/spend controls, private-context policies, audit, retention decisions and payload-bound human approvals for consequential tools. See [deployment plan](DEPLOYMENT.md).
