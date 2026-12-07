# KindLoop — Your Year in Kindness

> Pay kindness forward anonymously, watch your kindness tree grow, and explore your Year in Kindness.

Built for **Netlify Unwrapped (Track 2, Dec 8–14, 2026)** · Theme: **Year in review** · Featured primitive: **Netlify Database**.

### Naming Alternatives (replacing working title "Ripple")
1. **KindLoop** *(selected)* — Warm, globally neutral, evokes a living community of connected kindness trees.
2. **Bough** — Short, poetic, highlights branching chains of generosity.
3. **Sunroot** — Grounded and hopeful, reflecting roots in a larger tree and golden Full Circles.

---

## How KindLoop Uses Netlify Database
- **Relational Tree & Closure Table**: `users` and `tree_closure` (`ancestor_id`, `descendant_id`, `depth`) store every pay-it-forward chain in managed PostgreSQL without requiring privileged extensions like `ltree`.
- **Single-Transaction Redemption & Full Circle Detection**: Redeeming a single-use Kindness Seed (`seeds`, `redemptions`) locks the seed row (`FOR UPDATE`), records the link, checks `tree_closure` for ancestor-descendant loops (`full_circle_events`), and inserts anonymous notifications—all inside one atomic transaction.
- **SQL Time-Series Growth Replays**: "Your Year in Kindness" uses `DATE_TRUNC` monthly buckets joined against `tree_closure` to replay how a user's tree grew across the year, plus anonymous weekly global activity (`global-review`, strictly excluding demo rows).
- **Isolated Private Profile Table**: `user_profiles` (`first_name`, `email_normalized`, `password_hash`) is strictly separated from all public, tree, stats, notification, Year in Kindness, global review, and demo queries.

---

## Local Development & Testing

### Prerequisites
- Node.js 22+
- npm (or pnpm/bun)

### Quick Start (Local Preview with Embedded PostgreSQL)
When `NETLIFY_DB_URL` is not set, KindLoop automatically runs real PostgreSQL locally using `@electric-sql/pglite`, applies all SQL migrations in `netlify/database/migrations/`, and seeds the read-only Demo tree idempotently.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Using Netlify CLI & Netlify Database
```bash
# Link or initialize Netlify Database
netlify database init

# Inspect migration status
netlify database status

# Apply migrations locally
netlify database migrations apply

# Seed the read-only demo tree into your active database
npm run seed:demo

# Run with Netlify Functions + Netlify Database locally
netlify dev
```

### Judge Test Instructions
1. **Instant Demo (No Sign-Up)**: Click **Try the demo** on the landing screen (or open `/?demo=1`) to inspect a pre-seeded 275+ descendant tree clearly labelled **Sample data** with 3 Full Circles, the procedural organic tree illustration, the matching `d3-hierarchy` chart, and the swipeable **Year in Kindness** recap.
2. **Real Registration & Seed Flow**:
   - Register a new account (includes First Name, Email, Password with show/hide toggle, 13+ checkbox, and Privacy Notice above Submit).
   - Save the one-time Recovery Key shown after sign-up.
   - Click **I did something kind** to generate a single-use 90-day Kindness Seed (QR code, `/s/<CODE>` link, and manual code).
   - Open the `/s/<CODE>` link in a fresh/incognito session (or register a second user with the code) to see the branch link, then create a seed as the second user to activate their branch.
3. **Full Circle**: If User A redeems a seed created by a descendant (e.g., User B or User C), both receive an anonymous **Full Circle** notification in **Inbox** and a golden blossom appears near User A's trunk.
4. **Account Deletion (Ghost Node)**: Delete an account in **Settings & Privacy**—personal profile data is permanently removed while the tree node turns into a faded ghost twig so descendant chains remain intact.

### Automated Tests
```bash
npm test
npx tsx --test src/server/api.test.ts
```

---

## Privacy Summary
- **Stored**: First name or nickname, normalized email, salted `scrypt` password hash, random non-sequential 4-character ID, hashed recovery key, and timestamped anonymous tree links / seed redemptions / Full Circle events.
- **Public Anonymity**: Other users never see your name, email, or random ID. Tree responses and Year in Kindness share cards contain counts and anonymous structural nodes only.
- **System-Level Access**: Encrypted in transit over HTTPS; the app operator and Netlify infrastructure have administrative access solely to run and maintain the service. No ads, no trackers, and no data selling.
- **Deletion**: Deleting an account immediately removes the `user_profiles` row and notifications, expires open seeds, and converts the `users` node to `'ghost'`.
