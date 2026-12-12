# Sandiq

A New Year bot for Telegram, everything in one place: Qorbobo videos that say a child's name, live animated greeting cards, and a letter chest that friends fill and you open on 1 January. Coming soon: a 2026 recap for Telegram accounts and channels. The bot is the front door: a banner and a few big buttons.

```
web/      the mini app: chest, writing a letter, the 1 January stories, the live card (plain HTML, CSS, JavaScript)
web/js/anim.js    every animation, frame by frame; the app plays it live and the server turns it into MP4
web/js/chest.js   the dowry chest in six skins; used by the app and by the bot's pictures
server/   API, Telegram bot, payments, video rendering, notifications (Node 22, Fastify, grammY, Postgres)
```

## What a person sees

**In the bot.** `/start` asks two things: language and name. Then the menu: a banner listing everything the bot does (with their own chest, letter count and days left) and these buttons:

1. **Qorbobodan video**: one button per video type. A tap sends that type's sample; under it, "Farzandim uchun yaratish" asks the child's name. The free one is made at once; a paid one shows the price and the card to pay to, and is made by itself once the payment is approved. Works without a chest, so parents who come from a shared video are asked nothing else.
2. **Jonli tabrik yasash**: the bot asks who it is for, their name, the tone, shows a text (another one, or write your own), then a grid of six designs. A few seconds later an animated video arrives: the envelope comes in, the wax seal breaks, the letter unfolds and writes itself, with music. Plus a live link where the friend opens the envelope themselves.
3. **Xatlar sandig'im**: opens the mini app on their chest.
4. **2026 yakunim**: "coming soon" for now. **Til**: language.

**Sharing sends pictures, not bare links.** With inline mode on (BotFather, `/setinline`), "Oilaga yuborish" under a Qorbobo video sends the video itself into the chat the person picks, with a button "Farzandimga ham video" that brings the next parent in. A tabrik is shared as its video with a button that opens it live. Sharing the chest from the mini app sends a picture with the owner's name, chest and letter count, and a "Xat tashlash" button (Telegram's prepared messages; older Telegram apps get the plain link).

**In the mini app.** One screen: the chest, the count, the countdown, one button, six skins to pick from. A friend who opens the link sees the owner's chest, writes on a paper sheet in handwriting, picks a wax seal, and watches the letter fold, seal and fly into the chest. On 1 January the chest opens and the letters play as stories, one per screen.

## Prices (so'm)

| Item | Price | Where it is set |
| --- | --- | --- |
| Rishton, Oltin, Anor card designs | 4 900 each, kept forever | `web/js/anim.js`, `DESIGNS` |
| Good child certificate (guvohnoma) | 9 900 per child | `web/js/anim.js`, `QORBOBO` |
| Gift box (sovg'a) | 14 900 per child | same |
| Qorbobo's letter (xat) | 19 900 per child | same |
| Gold chest skin | 9 900 | `web/js/chest.js`, `SKINS` |
| Qorbobo's call | shown as "tez orada" | same |

Free: the chest, letters, three card designs, the first Qorbobo video, five chest skins.

## Payments

1. Someone picks a paid item. The bot shows the price, your card number and an order number.
2. They transfer the money and send a photo of the receipt to the bot.
3. The receipt lands in `ADMIN_CHAT_ID` with Approve and Reject buttons. Only people in `ADMIN_IDS` can press them, and the first press counts.
4. On approval the bot makes and sends the item by itself. On rejection it tells the person.

**Rahmat or another payment service.** Set `PAY_LINK` and a pay button appears. Payments reported to `POST /pay/webhook` are approved automatically: body `{ "order": "SABC123", "amount": 9900, "status": "paid" }`, header `x-signature` = HMAC-SHA256 of the raw body with `PAY_WEBHOOK_SECRET`, in hex. Rahmat's real merchant API was not available to me, so this is a general shape. When you get their docs, only `server/src/shop.js` (`checkSignature` and `webhook`) needs to change.

**One risk to know.** Telegram's rules ask bots to sell digital goods through Telegram Stars. Card transfers for digital items are what Archa did, and many bots do the same, but Telegram can limit a bot for it. The rest of the product does not depend on payments.

## Videos

Every video is drawn by code from `web/js/anim.js`: no AI video service and nothing to pay per video. On a small test machine one 12-second video took about 10 seconds on one core. Each finished video is uploaded to Telegram once and reused by its file id, so a repeated request costs nothing. Render files are deleted after 3 days.

- **Music**: a music-box "Jingle Bells" made in code (the 1857 tune is in the public domain).
- **Voice**: set `VOICE_URL` to your brother's service. The server sends `{ "text", "lang", "voice": "qorbobo" }` and expects audio back (mp3 or wav). Qorbobo then says the child's name over the music. If the service fails, the video still goes out with music only.
- **Qorbobo drawn in code, six looks.** `web/js/character.js` draws him frame by frame: Toshkent Qorbobosi (blue, do'ppi band, Chimgan and a tiled dome), Otkritka (Soviet-postcard style, snowy forest), Bolajon (round, for little ones, kindergarten hall), Olov yonida (fireside, reading glasses), Kumush (silver, ice palace, northern lights), Ayaz Ata (steppe, yurt). The face follows one kit: kind arched brows, twinkling eyes with smiling lower lids, cherry nose, rosy cheeks, and a mouth the moustache never hides. He blinks, breathes, waves, nods, his staff glows when he says the name. Parents pick the look in the bot before typing the name.
- **Lips follow the voice.** The words (with the child's name three times, "Madinajon") go to ElevenLabs with timestamps: every letter becomes a mouth shape at its exact moment, and the loudness opens the mouth wider. One recording per name serves all four video types and all six looks, and is kept, so each name is paid once (a few cents). With your own voice service (`VOICE_URL`), the mouth follows the loudness and the letters spread over the time. Without any voice he still waves and smiles.
- **Photo mode (optional).** `TALK_MODE=photo` uses the Qorbobo photo lip-synced on fal.ai instead (`FAL_KEY`, about $0.15 a second, roughly $0.90 per new name; free videos capped by `TALK_FREE_NEW_PER_DAY`).
- **Name bank** (photo mode): `sudo -u sandiq node scripts/talk-bank.js scripts/names-uz.txt uz` (in `/opt/sandiq/server`) makes the clips for 130 common names ahead of time and prints the cost first.
- **Keys**: `sudo bash /root/sandiq/server/deploy/keys.sh` asks for the Claude key (tabrik texts), the ElevenLabs key and voice name (for example `sandiq`, a cloned voice), the fal.ai key and an optional voice service. It hides what you type, checks each key with its service, saves only the ones that work and restarts.
- **Voice without lip sync**: with ElevenLabs set but no fal.ai key, Qorbobo already speaks the child's name in that voice over the animated portrait.

## Run it on a laptop

```
cd server
npm ci
cp .env.example .env      # put BOT_TOKEN in, set BOT_MODE=polling, leave DATABASE_URL empty
npm start
```

Open `web/index.html` straight from disk to see the mini app in sample mode (the "Namuna" button adds letters, shows a friend's view, a live card and the 1 January opening).

## Tests

```
cd server
npm test
```

62 tests: the bot conversation (onboarding, card questions, paid design with receipt and approval, the Qorbobo type list with samples and payment, sharing by inline mode and prepared messages, invites, skins, deleting data), the talking-clip service against a fake fal.ai, the timed voice against a fake ElevenLabs, lip-sync shapes, all six looks drawing, sealed letters, limits, payments and the webhook, notification timing, real MP4 rendering with and without voice, and path tricks against the file server. Telegram is replaced by a recorder. To run them against a real Postgres: `TEST_DATABASE_URL=postgres://user:pass@host:5432/postgres npm test`.

## Put it on a server (Hetzner or any Ubuntu)

1. **Domain (optional)**: with no domain, press Enter at the domain question and the installer uses a free address made from the server's IP, like `sandiq-65-21-104-7.nip.io`, with a real HTTPS certificate. With a domain, add an A record pointing at the server's IP first.
2. **On the server**, as root:
   ```
   apt-get update && apt-get install -y git
   git clone https://github.com/alisherovuz/sandiq /root/sandiq
   bash /root/sandiq/server/deploy/install.sh
   ```
   The installer asks for the domain, the bot token, your Telegram id and the card, then sets up Node 22, ffmpeg, PostgreSQL, the service and HTTPS (Caddy, or your existing Nginx with a certificate). It is safe to run again.
3. **BotFather**: Bot Settings, Configure Mini App, switch on the Main Mini App and set its address to `https://your-domain`. Otherwise set `LINK_MODE=start` in `/opt/sandiq/server/.env`. Also send `/setinline`, pick the bot and type a placeholder like `Ulashish...`: this is what lets share buttons send videos and pictures.
4. **Update later**: `cd /root/sandiq && git pull && bash server/deploy/install.sh`. Logs: `journalctl -u sandiq -f`.
5. **Moving to a real domain later**: point the domain at the server, run `DOMAIN=app.sandiq.uz bash /root/sandiq/server/deploy/install.sh`, then change the Mini App address in BotFather. Links people already shared are `t.me/sandiq_app?...` links, so they keep working.

Videos are CPU work: a server with 4 or more cores is a good start (`RENDER_CONCURRENCY` in `.env`).
5. **Before any advertising, check on a phone** (nothing here has met the real Telegram yet):
   - `/start` asks language and name, then shows the menu
   - Tabrik: all questions, a free design, the video arrives, the live link opens and the envelope opens on tap
   - Qorbobo: each type's sample, the free video, one paid video paid by card and approved from the admin chat, "Oilaga yuborish" into another chat
   - A friend writes a letter from your link; "first letter" message arrives
   - Story sharing from the mini app
   - `/stats`, `/delete`

## Not built

- Qorbobo's phone call. The 2026 recap for accounts and channels.
- Automatic Rahmat payments: waiting for their API docs.
- Kazakhstan and Kyrgyzstan: no Kazakh or Kyrgyz text yet.
- Channel chests with a public counter.
- A load test. The tests prove the rules, not the speed under a million users.
