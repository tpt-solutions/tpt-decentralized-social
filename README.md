# TPT Decentralized Social Network

A privacy-focused, decentralized social networking platform built with pure Node.js, PostgreSQL, and modern web technologies.

## 🚀 Features

- **Decentralized Architecture**: User-controlled data with IPFS integration
- **End-to-End Encryption**: Cryptographic key management for secure communications
- **Self-Sovereign Identity**: Users own their digital identity and data
- **Privacy-First Design**: No data harvesting, transparent data practices
- **Modern UI**: Responsive design with Tailwind CSS
- **SaaS Model**: Subscription tiers with add-on services
- **RBAC System**: Comprehensive role-based access control
- **API-First**: RESTful API for third-party integrations

## 🛠 Tech Stack

- **Backend**: Pure Node.js (no frameworks)
- **Database**: PostgreSQL
- **Frontend**: Vanilla JavaScript + Tailwind CSS
- **Decentralization**: IPFS, Web3.js
- **Authentication**: JWT with cryptographic keys
- **Payments**: Stripe, PayPal, Paddle integration
- **Email**: Node.js mail with Mailgun fallback

## 📋 Prerequisites

- Node.js 18+
- PostgreSQL 13+
- IPFS daemon (optional, for full decentralization)
- Git

## 🚀 Quick Start

1. **Clone the repository**
   ```bash
   git clone https://github.com/yourusername/tpt-social.git
   cd tpt-social
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up PostgreSQL database**
   ```sql
   CREATE DATABASE tpt_social;
   CREATE USER tpt_user WITH PASSWORD 'your_password';
   GRANT ALL PRIVILEGES ON DATABASE tpt_social TO tpt_user;
   ```

4. **Configure environment variables**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

5. **Start the server**
   ```bash
   npm start
   ```

6. **Open your browser**
   ```
   http://localhost:3000
   ```

## ⚙️ Configuration

### Environment Variables

Copy `.env.example` to `.env` and fill in the values. Never commit `.env`.

#### Variables read by the running app

These are the variables the modules started by `server.js` (`app.js`, `routes/`, `config/database.js`, `utils/auth.js`, `websocket.js`) actually read.

| Variable | Default | Purpose |
|----------|---------|---------|
| `PORT` | `3000` | HTTP port the server listens on |
| `NODE_ENV` | unset | `development`, `test` or `production` |
| `DB_HOST` | `localhost` | PostgreSQL host |
| `DB_PORT` | `5432` | PostgreSQL port |
| `DB_NAME` | `tpt_social` | PostgreSQL database name |
| `DB_USER` | `postgres` | PostgreSQL user |
| `DB_PASSWORD` | `password` | PostgreSQL password (set this; the default is only a fallback) |
| `JWT_SECRET` | unset | Signing key for JWTs (24h expiry). **Required when `NODE_ENV=production`**: the server will not start without it. Outside production, a public development secret is used with a warning |
| `SESSION_IDLE_MINUTES` | `30` | Minutes of inactivity before a session ends |
| `FRONTEND_URL` | `http://localhost:3000` | Base URL used in verification and password reset links |
| `SMTP_HOST` | unset | SMTP server for verification and password reset email. Without SMTP or Mailgun, no email is sent and a warning is logged |
| `SMTP_PORT` | `587` | SMTP port (465 uses TLS) |
| `SMTP_USER` | unset | SMTP login and sender address |
| `SMTP_PASSWORD` | unset | SMTP password |
| `MAILGUN_API_KEY` | unset | Mailgun API key. Used when SMTP is not configured or fails |
| `MAILGUN_DOMAIN` | unset | Mailgun sending domain |
| `ENCRYPTION_KEY` | unset (**required**) | 64 hex characters (`openssl rand -hex 32`). Encrypts user private keys at rest. Registration fails without it. Keep it safe: losing it makes stored keys unreadable |

#### Other variables in `.env.example`

These are read by modules that are not mounted by `server.js` yet. Setting them has no effect on the current API.

| Group | Variables |
|-------|-----------|
| Server | `HOST`, `CORS_ORIGIN`, `LOG_LEVEL` |
| Redis (optional cache) | `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_DB` |
| Email (other providers) | `EMAIL_PROVIDER`, `SENDGRID_API_KEY` |
| Crypto | `CRYPTO_CHAIN_ID`, `CRYPTO_RPC_URL`, `CRYPTO_USDC_ADDRESS`, `CRYPTO_MERCHANT_ADDRESS`, `CRYPTO_CONFIRMATIONS`, `CRYPTO_START_BLOCK`, `CRYPTO_SCAN_INTERVAL_MS` |
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_BASIC`, `STRIPE_PRICE_PRO` |
| PayPal | `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` |
| IPFS | `IPFS_ENABLED`, `IPFS_HOST`, `IPFS_PORT`, `IPFS_PROTOCOL`, `IPFS_GATEWAY` |
| Web3 | `WEB3_PROVIDER`, `CHAIN_ID` |

If you have user accounts from before private keys were encrypted, run `ENCRYPTION_KEY=... node scripts/encrypt-private-keys.js` once. It is safe to run again.

#### Variables read by unmounted modules

These are read by root-level and service modules that the running app does not load yet. Setting them has no effect on the current API. Each one is listed with the files that read it.

| Variable | Read by |
|----------|---------|
| `ALLOWED_ORIGINS` | `middleware/cors.js` |
| `AMPLITUDE_API_KEY` | `advanced_integrations.js` |
| `AMPLITUDE_SECRET_KEY` | `advanced_integrations.js` |
| `AWS_ACCESS_KEY_ID` | `advanced_integrations.js`, `integration_hub.js` |
| `AWS_CLOUDFRONT_URL` | `advanced_integrations.js`, `integration_hub.js` |
| `AWS_REGION` | `advanced_integrations.js`, `integration_hub.js` |
| `AWS_S3_BUCKET` | `advanced_integrations.js`, `integration_hub.js` |
| `AWS_SECRET_ACCESS_KEY` | `advanced_integrations.js`, `integration_hub.js` |
| `AWS_SES_DOMAIN` | `advanced_integrations.js` |
| `COINBASE_API_KEY` | `advanced_integrations.js`, `services/integrations/PaymentIntegrations.js` |
| `COINBASE_WEBHOOK_SECRET` | `advanced_integrations.js`, `services/integrations/PaymentIntegrations.js` |
| `DATABASE_URL` | `routes/health.js` |
| `DISCORD_BOT_TOKEN` | `advanced_integrations.js`, `integration_hub.js` |
| `DISCORD_CLIENT_ID` | `advanced_integrations.js`, `integration_hub.js` |
| `DISCORD_GUILD_ID` | `advanced_integrations.js`, `integration_hub.js` |
| `EMAIL_SERVICE` | `routes/health.js` |
| `FACEBOOK_ACCESS_TOKEN` | `advanced_integrations.js` |
| `FACEBOOK_APP_ID` | `advanced_integrations.js` |
| `FACEBOOK_APP_SECRET` | `advanced_integrations.js` |
| `FACEBOOK_PAGE_ID` | `advanced_integrations.js` |
| `GA_API_SECRET` | `advanced_integrations.js`, `integration_hub.js` |
| `GA_MEASUREMENT_ID` | `advanced_integrations.js`, `business_intelligence.js`, `integration_hub.js` |
| `GA_SERVICE_ACCOUNT_KEY` | `advanced_integrations.js` |
| `GA_TRACKING_ID` | `business_intelligence.js` |
| `GCS_BUCKET` | `advanced_integrations.js` |
| `GCS_KEY_FILE` | `advanced_integrations.js` |
| `GCS_PROJECT_ID` | `advanced_integrations.js` |
| `GITHUB_OWNER` | `advanced_integrations.js` |
| `GITHUB_REPO` | `advanced_integrations.js` |
| `GITHUB_TOKEN` | `advanced_integrations.js` |
| `HUBSPOT_API_KEY` | `advanced_integrations.js` |
| `HUBSPOT_PORTAL_ID` | `advanced_integrations.js` |
| `IFTTT_API_KEY` | `advanced_integrations.js`, `integration_hub.js` |
| `IFTTT_EVENT_NAME` | `advanced_integrations.js`, `integration_hub.js` |
| `IPFS_API` | `config/environments.js` |
| `IPFS_PINNING_SERVICE` | `advanced_integrations.js`, `integration_hub.js` |
| `JIRA_API_TOKEN` | `advanced_integrations.js` |
| `JIRA_HOST` | `advanced_integrations.js` |
| `JIRA_PROJECT_KEY` | `advanced_integrations.js` |
| `JIRA_USERNAME` | `advanced_integrations.js` |
| `LINKEDIN_ACCESS_TOKEN` | `advanced_integrations.js` |
| `LINKEDIN_CLIENT_ID` | `advanced_integrations.js` |
| `LINKEDIN_CLIENT_SECRET` | `advanced_integrations.js` |
| `LINKEDIN_ORGANIZATION_ID` | `advanced_integrations.js` |
| `MAILCHIMP_API_KEY` | `advanced_integrations.js` |
| `MAILCHIMP_AUDIENCE_ID` | `advanced_integrations.js` |
| `MAILCHIMP_SERVER` | `advanced_integrations.js` |
| `MAKE_API_KEY` | `advanced_integrations.js` |
| `MAKE_WEBHOOK_URL` | `advanced_integrations.js` |
| `MIXPANEL_API_SECRET` | `advanced_integrations.js`, `integration_hub.js` |
| `MIXPANEL_PROJECT_TOKEN` | `advanced_integrations.js`, `integration_hub.js` |
| `MIXPANEL_SERVICE_ACCOUNT` | `advanced_integrations.js` |
| `QUICKBOOKS_CLIENT_ID` | `advanced_integrations.js` |
| `QUICKBOOKS_CLIENT_SECRET` | `advanced_integrations.js` |
| `QUICKBOOKS_COMPANY_ID` | `advanced_integrations.js` |
| `REDIS_URL` | `routes/health.js` |
| `SALESFORCE_CLIENT_ID` | `advanced_integrations.js` |
| `SALESFORCE_CLIENT_SECRET` | `advanced_integrations.js` |
| `SALESFORCE_PASSWORD` | `advanced_integrations.js` |
| `SALESFORCE_SECURITY_TOKEN` | `advanced_integrations.js` |
| `SALESFORCE_USERNAME` | `advanced_integrations.js` |
| `SENDGRID_VERIFIED_SENDER` | `advanced_integrations.js`, `integration_hub.js` |
| `SENTRY_AUTH_TOKEN` | `advanced_integrations.js` |
| `SENTRY_DSN` | `advanced_integrations.js` |
| `SENTRY_PROJECT_ID` | `advanced_integrations.js` |
| `SLACK_ALERTS_CHANNEL` | `advanced_integrations.js` |
| `SLACK_BOT_TOKEN` | `advanced_integrations.js`, `business_intelligence.js`, `integration_hub.js` |
| `SLACK_BUSINESS_BOT_TOKEN` | `advanced_integrations.js` |
| `SLACK_DEFAULT_CHANNEL` | `advanced_integrations.js`, `integration_hub.js` |
| `SLACK_SALES_CHANNEL` | `advanced_integrations.js` |
| `SLACK_SIGNING_SECRET` | `advanced_integrations.js`, `integration_hub.js` |
| `SLACK_SUPPORT_CHANNEL` | `advanced_integrations.js` |
| `SLACK_WEBHOOK_URL` | `business_intelligence.js` |
| `TEAMS_APP_ID` | `advanced_integrations.js` |
| `TEAMS_APP_SECRET` | `advanced_integrations.js` |
| `TEAMS_TENANT_ID` | `advanced_integrations.js` |
| `TWILIO_ACCOUNT_SID` | `integration_hub.js` |
| `TWILIO_AUTH_TOKEN` | `integration_hub.js` |
| `TWILIO_PHONE_NUMBER` | `integration_hub.js` |
| `TWITTER_ACCESS_TOKEN` | `advanced_integrations.js`, `integration_hub.js` |
| `TWITTER_ACCESS_TOKEN_SECRET` | `advanced_integrations.js`, `integration_hub.js` |
| `TWITTER_API_KEY` | `advanced_integrations.js`, `integration_hub.js` |
| `TWITTER_API_SECRET` | `advanced_integrations.js`, `integration_hub.js` |
| `TWITTER_BEARER_TOKEN` | `advanced_integrations.js` |
| `USER` | `scripts/deploy.js` |
| `VALID_API_KEYS` | `middleware/auth.js` |
| `WEB3_PRIVATE_KEY` | `config/secrets.js` |
| `XERO_CLIENT_ID` | `advanced_integrations.js` |
| `XERO_CLIENT_SECRET` | `advanced_integrations.js` |
| `XERO_TENANT_ID` | `advanced_integrations.js` |
| `ZAPIER_API_KEY` | `advanced_integrations.js`, `business_intelligence.js`, `integration_hub.js` |
| `ZAPIER_WEBHOOK_URL` | `advanced_integrations.js`, `integration_hub.js` |


## 📁 Project Structure

```
tpt-social/
├── server.js              # Main server file
├── package.json           # Dependencies and scripts
├── .env                   # Environment configuration
├── views/                 # HTML templates
│   └── index.html        # Homepage
├── static/               # Static assets
│   ├── css/
│   │   └── styles.css    # Styles with Tailwind
│   └── js/
│       └── app.js        # Frontend JavaScript
├── business_case.md      # Business documentation
├── todo.md               # Development checklist
└── README.md             # This file
```

## 🔐 Authentication & Security

### User Registration
- Email verification required
- Cryptographic key pair generation
- Password hashing with bcrypt
- JWT token issuance

### Data Encryption
- Client-side encryption before transmission
- Server-side encryption at rest
- User-controlled private keys
- End-to-end encrypted messaging

### Access Control
- Role-Based Access Control (RBAC)
- Permission-based API endpoints
- Session management with automatic logout
- Multi-factor authentication support

### Your Data

- `GET /api/account/export` returns everything the service holds about you as JSON: profile, posts, subscriptions and payment records. Password hashes, private keys, MFA secrets, recovery codes and sessions are never included
- `DELETE /api/account` permanently deletes your account after you confirm your password. Your posts and sessions are removed. Payment records are kept for accounting, with the link to you cleared. Deletion is refused while a paid subscription is active; cancel it first, because the service does not call Stripe to cancel on your behalf
- `GET /api/account/did` returns your decentralized identifier: a `did:key` built from an Ed25519 key pair, created on first request, with its W3C DID document. The private key is stored encrypted with `ENCRYPTION_KEY` and is never returned. No registry or chain is involved, so the DID can be verified offline
- `GET /api/admin/analytics` (requires `users:read`) returns aggregate counts only: users, verification and MFA rates, posts and plan sizes. It returns no per-user data

## 💰 Subscription & Payments

### Pricing Tiers

| Plan | Price | Features |
|------|-------|----------|
| Free | $0 | Up to 20 posts. The plan for every account without a paid subscription |
| Basic | $9.99/mo, or $99.90/year in USDC | Up to 100 posts |
| Pro | $19.99/mo, or $199.90/year in USDC | Unlimited posts |
| Enterprise | Custom | Sold by hand; no self-serve checkout |

Free cannot be bought. Annual USDC purchases cost ten months and last 365 days.

### Payment Integration
- **Crypto (USDC)** is the decentralised option: pay from your own wallet, no funds held by the service (see Crypto Payments below)
- **Stripe** handles card payments for users who prefer them. PayPal and Paddle are not implemented
- Self-serve checkout for Basic and Pro (`POST /api/payments/checkout`)
- Entitlement: `active`, `trialing` and `past_due` keep the paid plan; `canceled` and `unpaid` fall back to Free
- Payment retries and dunning are handled by Stripe. A failed invoice marks the subscription `past_due`
- Webhook at `POST /api/payments/webhook`, verified with `STRIPE_WEBHOOK_SECRET` against the raw request body. It handles `checkout.session.completed`, `customer.subscription.created|updated|deleted` and `invoice.payment_failed`
- Posts over the plan limit (20 on Free, 100 on Basic) return `402`

### Crypto Payments (USDC)

Pay for Basic or Pro in USDC on an EVM chain. The service never holds funds: the customer sends the exact amount from their own wallet to the merchant address, and the service reads the public chain to confirm it.

1. `POST /api/payments/crypto/intents` with `{ plan: pro, payerAddress: 0x… }`. Returns the exact amount (for example `19.990000`), the USDC contract, the chain id and the merchant address. The quote expires after 60 minutes.
2. The customer sends that exact amount from `payerAddress`.
3. The watcher (inside the server process, started when `CRYPTO_RPC_URL` is set) reads USDC `Transfer` events to the merchant address. A transfer confirms a purchase when it comes from the same address, for the same amount, before the quote expires. The purchase grants 30 days. Buying again before the period ends adds 30 days on top.
4. `GET /api/payments/crypto/intents/:id` shows pending, paid or expired.

Rules and limits:
- Only blocks with `CRYPTO_CONFIRMATIONS` (default 12) confirmations are read, which limits reorg risk.
- Each transfer is recorded once, so rescans cannot grant a payment twice.
- Underpayments, overpayments, transfers from other wallets and payments after expiry are recorded in `crypto_transfers` with no intent. They need manual review; the service does not refund automatically.
- The chain id is checked against the RPC node before each scan.
- Up to three unpaid quotes can be open per account.
- **Refunds**: a payment that is wrong in amount, late, or from another wallet is refunded by hand from the merchant wallet within 14 days. Admins record each decision with `POST /api/admin/crypto/transfers/:id/resolve` (refunded with the refund transaction hash, or dismissed). The quote states this policy.
- **Renewals**: crypto periods do not renew by themselves. Customers get one email three days before a period ends (only if mail is configured).
- **Retention**: unmatched transfers keep the payer address for 90 days, then it is removed. The amount and block are kept.

Configuration: `CRYPTO_CHAIN_ID`, `CRYPTO_RPC_URL`, `CRYPTO_USDC_ADDRESS`, `CRYPTO_MERCHANT_ADDRESS`, `CRYPTO_CONFIRMATIONS`, `CRYPTO_START_BLOCK` (optional; the default is to start from the current block) and `CRYPTO_SCAN_INTERVAL_MS`. Nothing has been tested against a live chain yet; the tests use a fake RPC node.

Configure a webhook endpoint in Stripe that points to `/api/payments/webhook`, and subscribe it to the events above.

## 🌐 Decentralization Features

### IPFS Integration
- **Pinning**: with `IPFS_ENABLED=true`, each new post is added to the IPFS node and pinned. Its CID is stored in `posts.cid` and returned in the post
- **Verification**: the content is added as one raw block with a CIDv1 computed locally. The node must answer with that CID, and the digest inside the CID is the post's SHA-256 `content_hash`. Anyone can recompute the CID from the content to check it
- **Retry queue**: if the node is down or answers with a different CID, the post is still saved and the pin is queued. Jobs retry with backoff (2, 4, 8 minutes ...) up to 8 attempts, then stay in `ipfs_jobs` with the last error for an operator
- **Unpin on deletion**: deleting an account queues an unpin for each of its pinned posts. Copies held by other nodes cannot be recalled, and the account deletion notice says so
- The worker runs inside the server process when `IPFS_ENABLED=true`
- Content addressing with hashes
- Immutable content history

### Installable Web App
- A web manifest and icon let the site be installed on a phone or desktop (`/manifest.webmanifest`)
- A service worker caches the app shell so it opens offline (`/sw.js`). API responses are never cached
- The layout is responsive by design; it has not yet been checked in a browser

### Self-Sovereign Identity
- DID (Decentralized Identifier) support
- Verifiable credentials
- User-controlled identity data
- Cross-platform identity portability

### Blockchain Integration
- Smart contract interactions
- On-chain reputation systems
- Decentralized governance
- Cryptocurrency payments

## 📊 API Documentation

### Authentication Endpoints

#### POST /api/auth/register
Register a new user account.

**Request Body:**
```json
{
  "username": "johndoe",
  "email": "john@example.com",
  "password": "securepassword"
}
```

**Response (201):**
```json
{
  "userId": 123,
  "publicKey": "rsa_public_key",
  "emailVerificationRequired": true
}
```

No token is issued until the email address is verified. A verification link is emailed to the address.

#### POST /api/auth/verify-email
**Request body:** `{ "token": "<token from the email>" }`. Links expire after 24 hours and work once. A new registration or a resend replaces an outstanding link.

#### POST /api/auth/resend-verification
**Request body:** `{ "email": "john@example.com" }`. Always answers `200` with the same message, whether or not an unverified account exists. Limited to 5 requests per 15 minutes per IP and address.

#### POST /api/auth/login
Authenticate a verified user. Accounts that have not verified their email get `403`, but only after the password is correct, so the response does not reveal accounts to strangers.

If the account has MFA enabled, include `code` (a six-digit authenticator code, or a recovery code). Without it the response is `401` with `"mfaRequired": true`.

**Request Body:**
```json
{
  "email": "john@example.com",
  "password": "securepassword"
}
```

**Response:**
```json
{
  "token": "jwt_token_here",
  "userId": 123,
  "publicKey": "rsa_public_key"
}
```

### Content Endpoints

#### GET /api/posts
Retrieve user posts (authenticated).

#### POST /api/posts
Create a new post (authenticated).

**Request Body:**
```json
{
  "content": "Hello, decentralized world!",
  "isPublic": true,
  "tags": ["decentralization", "privacy"]
}
```

#### GET /api/auth/me
Return the profile of the token holder (`id`, `email`, `username`, `role`, `public_key`, `created_at`). Requires `Authorization: Bearer <token>`.

#### POST /api/auth/logout
End the current session. Its token is rejected from then on. Other sessions for the same user are unaffected. Requires a token.

#### POST /api/auth/forgot-password
Request a password reset link. **Request body:** `{ "email": "john@example.com" }`. Always answers `200` with the same message, whether or not the account exists. Reset links expire after one hour, and a new request replaces any outstanding link. Limited to 5 requests per 15 minutes per IP and address.

#### POST /api/auth/reset-password
**Request body:** `{ "token": "<token from the email>", "password": "newpassword" }`. Each token works once. Passwords must be at least 8 characters. Every existing session for the account is ended.

#### Multi-factor authentication (MFA)
Uses time-based one-time codes (RFC 6238, SHA-1, 6 digits, 30 seconds), compatible with common authenticator apps. A code can be used once, and clock drift of one step is allowed.

1. `POST /api/auth/mfa/setup` (signed in): returns a `secret` and an `otpauthUri` to add to the app. Nothing changes yet.
2. `POST /api/auth/mfa/enable` with `{ "code": "123456" }`: confirms the app works, turns MFA on, and returns eight recovery codes **once**. Store them safely.
3. `POST /api/auth/mfa/disable` with `{ "code": "..." }` (a current code or an unused recovery code): turns MFA off.

Each recovery code works once. The secret is stored encrypted with `ENCRYPTION_KEY`.

#### Sessions
Each login creates a server-side session. A token is accepted only while its session exists, so logout takes effect immediately. A session ends after 30 minutes without activity (change with `SESSION_IDLE_MINUTES`) and always after 24 hours. WebSocket connections (`ws://host/?token=<token>`) follow the same rule: they are refused once the session has ended.

#### Roles and admin endpoints
Each user has a role, stored in `users.role`. Permissions are checked against the role in the database on every request.

| Role | Permissions |
|------|-------------|
| `user` | `posts:read`, `posts:write` |
| `admin` | all of the above, plus `users:read`, `users:manage` |

There is no API for granting roles. To make a user an admin, run `UPDATE users SET role = 'admin' WHERE email = '...';` in the database.

#### GET /api/admin/users
List users (`?limit=50&offset=0`, limit at most 100). Requires `users:read`: `401` without a session, `403` for other roles.

#### Rate limits
- `POST /api/auth/login`: 5 attempts per 15 minutes per IP and email, then `429`.
- `POST /api/auth/forgot-password` and `POST /api/auth/resend-verification`: 5 requests per 15 minutes per IP and email, then `429`.

#### Posts
- `POST /api/posts` accepts `content` (required, 1-5000 characters), `isPublic` (boolean, default `false`) and `tags` (up to 10 strings).
- `GET /api/posts` returns your own posts and public posts from everyone, newest first, up to 50.
- Post content is fixed once created. Each post stores `content_hash`, the SHA-256 of its text, and the database refuses any change to the content or its hash. Visibility and tags can still change.

#### Full reference
The complete, machine-readable description is an OpenAPI 3.0 document in [`docs/openapi.json`](docs/openapi.json), served by the running API at `GET /api/openapi.json`. Tests check that every documented operation is routed, so it stays in step with the code.

## 🧪 Testing

### Unit Tests
```bash
npm test
```

### Integration Tests
```bash
npm run test:integration
```

### End-to-End Tests
```bash
npm run test:e2e
```

## 🚀 Deployment

### Development
```bash
npm run dev
```

### Production
```bash
NODE_ENV=production npm start
```

### Docker Deployment
```bash
docker build -t tpt-social .
docker run -p 3000:3000 tpt-social
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📝 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

- **Documentation**: [docs.tptsocial.com](https://docs.tptsocial.com)
- **Email Support**: support@tptsocial.com
- **Community Forum**: [forum.tptsocial.com](https://forum.tptsocial.com)
- **FAQ**: [help.tptsocial.com](https://help.tptsocial.com)

## 🗺 Roadmap

### Phase 1 (Current)
- ✅ Basic user authentication
- ✅ PostgreSQL integration
- ✅ Frontend UI with Tailwind CSS
- ✅ RBAC system foundation
- 🔄 IPFS integration
- 🔄 Payment processing

### Phase 2 (Next 3 months)
- 🔄 End-to-end encryption
- 🔄 Decentralized identity
- 🔄 Mobile app development
- 🔄 Advanced analytics
- 🔄 Enterprise features

### Phase 3 (6+ months)
- 🔄 Blockchain integration
- 🔄 Decentralized governance
- 🔄 Global scaling
- 🔄 AI-powered features

## 📞 Contact

**TPT Social Team**
- Website: [tptsocial.com](https://tptsocial.com)
- Email: hello@tptsocial.com
- Twitter: [@TPTSocial](https://twitter.com/TPTSocial)

---

**Built with ❤️ for privacy and decentralization**
