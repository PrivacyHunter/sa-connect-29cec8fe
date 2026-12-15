# Roadmap

## Premium live panel
- [x] Keep the existing staff-only list and grant/revoke controls; add opt-in live updates and automatic expiry status changes.
- [x] Verify premium broadcasts, reconnect, role rules and status logic (15 tests passed); database triggers confirmed.
- [ ] Verify the signed-in premium panel and live revoke against real accounts — blocked: requesting email has no matching preview session; user must sign in in preview.

## Latest request
- [x] Allow staff roles to open the panel even when their account is read-only; keep member access and write restrictions enforced.
- [x] Add an incoming-message alert action that opens the matching conversation.
- [x] Allow image/video paste into chat and capture a photo or video in the chat before sending.
- [ ] Verify admin access and sending with the owner's live account — blocked: Lovable Cloud database and session mint were unavailable during this turn.

## Current request
- [x] Expand photo/video chat preview; include video playback controls and keep the preview if upload or message saving fails (unit tests added).
- [ ] Verify Storage tab cleanup after premium revoke — blocked: current owner has no matching app auth account; a non-owner revoke target is awaiting user choice.
- [ ] Confirm intended Cloud inactivity behavior — official docs say automatic pause is around 7 idle days, not configurable to 30 days; waiting for the user's preference.
- [x] Fix new-member chat discovery (removed contact-only discovery restriction).
- [x] Allow own-message edits within 15 minutes; premium members can read originals (deadline tests pass).
- [x] Add image crop and selectable video trimming before sending (real browser video trim verified).
- [x] Expand to the full Unicode emoji picker with native rendering and skin tones.
- [x] Check reported mobile-hook error (hook test and preview build pass; no TS2686 reproduced).
- [x] Add user-controlled last-seen and contact privacy with enforced protection.
- [x] Add premium members list, expiry, grant and revoke controls.
- [ ] Verify signed-in discovery, editing/history, crop, privacy and premium panel end-to-end — blocked: requesting user has no matching app account/session; sign in in the preview.

- [x] Sound preferences (message tones + call ringtones) now save to the account and sync to every device (sound_prefs table + merge tests).
- [x] One-view messages no longer flip to "One-view message expired" while the viewer is still reading them (isOneViewExpired + tests).
- [x] aqibasif14@gmail.com granted developer role (admin panel) and permanent premium (premium_until 9999) — verified rows in the database.
- [ ] Live signed-in check of /panel, /premium and one-view with the user's own account — blocked: session mint is not permitted for this account; user signs in via the preview.

## Completed
- [x] E2EE key convergence: creator-owns-key + queued rotation broadcast (src/lib/e2ee.ts)
- [x] Scenario A: live chat + same-context reload decryption (two accounts)
- [x] Wrap races fixed: in-flight key dedup, insert-not-upsert rotations, wrapper public key stored at wrap time
- [x] **Scenario B (brand-new device) VERIFIED 2026-10-28** — three fresh browsers in sequence:
  ali sends 3 probes → sara decrypts all 3 and replies → ali on a 2nd fresh device decrypts the reply.
  Fix: private key escrow encrypted with the login password (profiles.encrypted_private_key,
  PBKDF2 150k + AES-GCM); recovered at sign-in via setupKeysAfterSignIn (src/routes/auth.tsx).
  Falls back to the old rotate path for OAuth (no password) sign-ins.
- [x] **Divergent-device fix VERIFIED 2026-10-29** (16/16 two-account cases): a device whose key differs from the
  account key, or a restored session with no key, is locked and unlocks with the password instead of overwriting
  the account key; any member re-shares the key and re-encrypts readable history.
- [x] `[e2ee]` debug console logs removed from src/lib/e2ee.ts after verification
- [x] Signup 50 credits, live notification bell, one-view, premium save controls, deleted-note
- [x] Online/last seen, typing + recording animations, clear chat, block/report/report-and-block, premium self-unblock
- [x] Developer panel access, discover_members, referral code card
- [x] Last-seen timestamps, sent/delivered/seen ticks, delete-for-me / delete-for-everyone (premium note), chat wallpaper
- [x] Emoji/sticker/GIF picker (chat-picker.tsx): emoji insert, built-in GIF pack, gallery→sticker creation, favorites, recent stickers, "Save sticker" message menu — verified in preview 2026-10-29
- [x] Premium submission now REQUIRES the transaction (TRX) ID + screenshot — verified submit stays disabled without them
- [x] Chat list preview fixed: DB trigger keeps last_message_at/body in sync (previously never written); sticker/GIF/photo/voice previews show; delete-for-everyone updates the preview
- [x] Privacy fix: conversations were readable by every signed-in account (chat list leaked other people's DMs) — restrictive members-only read policy added + chat list filtered by membership
- [x] Admin Reports tab (/panel) with resolve/dismiss/ban; blocked-users list on profile
- Test credentials: ali.test@saconnect-test.com / sara.test@saconnect-test.com (password set by test harness 2026-10-28; escrow seeded for both)

## Open (optional / nice-to-have)
- [ ] OAuth (Google) sign-ins cannot recover the escrow (no password): history on a new device relies on the old rotate path until the password user re-wraps. Possible follow-up: creator-side re-wrap for members whose profile key changed.
- [ ] TURN relay for WebRTC calls behind strict NAT (currently STUN only)
- [ ] Automated voice-note send selector in the E2E script
- [ ] Web push notifications (optional)
