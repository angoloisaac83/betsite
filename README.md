# Instant Bets

A responsive football correct-score prediction platform built with React, TypeScript, Vite and Supabase.

## Supabase setup

1. Create a Supabase project and configure its Auth site URL and redirect URLs for `http://localhost:5173` and your production app origin.
2. In the Supabase SQL Editor, run [`supabase/migrations/20261201140000_initial_schema.sql`](./supabase/migrations/20261201140000_initial_schema.sql), [`supabase/migrations/20261201150000_book_paid_order_by_reference.sql`](./supabase/migrations/20261201150000_book_paid_order_by_reference.sql), [`supabase/migrations/20261201160000_set_pen_currency.sql`](./supabase/migrations/20261201160000_set_pen_currency.sql), [`supabase/migrations/20261201170000_realtime_prediction_score_updates.sql`](./supabase/migrations/20261201170000_realtime_prediction_score_updates.sql), and [`supabase/migrations/20261201180000_realtime_community_updates.sql`](./supabase/migrations/20261201180000_realtime_community_updates.sql), in that order.
   Existing projects should apply any migrations they have not run, including the currency migration. If a previous attempt stopped because a policy already existed, rerun the updated initial script; it recreates its policies safely.
3. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the project URL and publishable key. Never put a service-role key in the frontend.
4. Configure the admin registration key in Supabase SQL Editor. Replace the placeholder with the private key you intend to enter on `/admin`. The key is case-sensitive; keep the SQL containing it private:

   ```sql
   insert into private.admin_registration_config (id, key_hash)
   values ('global', extensions.crypt('123Junior', extensions.gen_salt('bf')))
   on conflict (id) do update
     set key_hash = excluded.key_hash, updated_at = now();
   ```

5. Run `npm install`, then `npm run dev`.
6. Open `/admin` to sign in or register an administrator. The key is checked by a rate-limited Supabase function and stored only as a password hash. The administrator email configured in the migration remains a bootstrap admin account.

If registration is rejected, verify that the configuration row was inserted and that you entered the same key. Existing accounts must use **Admin sign in**; registration is only for a new email. Registration is limited to 8 attempts per 15-minute window.

## Deploying on Vercel

The `vercel.json` rewrite serves the single-page app for direct routes such as `/admin`. Commit and redeploy this config, then open `https://your-domain/admin`. Set the `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` environment variables in the Vercel project settings before building.

The migration enables row-level security, creates the user profile on signup, and restricts prediction access to administrators and customers with paid, processing, or completed orders. Admin score edits and Community announcements are published through Supabase Realtime so users see updates without refreshing. The fixture list and Community channel start empty; administrators publish games, predictions, prices, and announcements. The platform defaults to Peruvian sol (PEN), and currency is configurable in Admin Studio under **Settings**. Changing the currency does not convert existing numeric game prices; review those prices after changing currencies.

When an administrator enters or edits a team name, the game form searches SofaScore for a football badge and previews the suggested logo. Verify the match before saving; uploaded logos remain available as a manual fallback.

## Platform behavior

Checkout is manual through Telegram; there is no payment gateway. Orders are saved in Supabase and remain pending until an administrator updates their status. Correct scores unlock after payment verification. Customers can then use the order reference in My Bookings to create one live booking containing the games from that order. Supabase verifies the reference belongs to the signed-in customer and that the order is paid, processing, or completed. Booking references are Lives only: the app does not connect to a sportsbook or place real bets. The administrator-selected currency applies to all game prices.

Only the shopping cart is stored in browser local storage. Accounts, profiles, fixtures, predictions, orders, bookings, settings, and announcements are stored in Supabase. Data from the earlier browser-only prototype is not automatically imported.

## Checks

```sh
npm run build
npm run lint
```
