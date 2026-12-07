# RailBird: X build-in-public playbook

## 1. Create the account (you do this, about 5 minutes)

I can't create it for you because signup needs your email or phone and a captcha.

**Handle options** (check which are free at x.com/signup):
`@railbird_xyz` · `@railbirdfun` · `@railbird_app` · `@getrailbird` · `@railbird_sol`

**Display name:** `RailBird 🎱`

**Bio (under 160 characters):**
> Bet on the match you're watching. Pool & snooker prediction markets on Solana, built on the pm-AMM. Solo dev, building in public. 🎱 Devnet.

**Link in bio:** your landing page URL (see the deploy steps below).

**Banner:** a green felt background with the text "Bet on the match you're watching". I can generate one if you want.

**Profile picture:** an 8-ball. The landing page's favicon is a good base. Chalkboard (`/chalkboard/` on the landing page) makes the profile picture and the header in the sizes X wants.

> [!NOTE]
> Use your **personal** account for the first follow, so it doesn't look empty. Follow @Predict_PM_AMM and @JustSparkIdeas first, then pool and snooker accounts, then Solana builders.

## 2. Rules for building in public

1. **One tweet a day, minimum.** Post at roughly the same time each evening.
2. **Show, don't tell.** Every post carries a screenshot, a screen recording, or a link to a transaction on Solscan.
3. **Never fake numbers.** If you have 3 users, say "3 users". Judges check on-chain, and honest numbers earn trust.
4. **Be clear about which network you mean.** Say "devnet (practice)" or "mainnet (real USDC, tiny stakes)" in every post that links to a market. Don't hype winnings or promote betting as a way to make money. Add "unaudited, only stake what you'd happily lose" to any mainnet post.
5. **Tag, don't spam.** Tag @Predict_PM_AMM when you ship something that uses the pm-AMM. Tag them no more than every other post.
6. **Reply to everyone** who comments. In week one, replies are your growth.

## 3. Launch thread (pin this)

Post this today, as soon as the account is live. Replace `[link]` with your URL.

> **1/** I'm building RailBird: bet on the pool or snooker match you're watching. 🎱
>
> Solo. One week. Solana hackathon. Following along? 🧵
>
> **2/** The problem: pro snooker has bookmakers. The money match at your local hall, or the stream with 2,000 people sweating a rack? That's handshake bets, cash, and "I'll send it after."
>
> **3/** RailBird: create a challenge → share a link → the rail backs a side in one tap → resolver settles → winners claim. Odds follow the stakes.
>
> **4/** Under the hood it's the pm-AMM (Paradigm's AMM designed for YES/NO outcome tokens), live on Solana. A match is a score that drifts, and that's what it was built for.
>
> **5/** I play pool a lot, so I'm building the thing I want at the table. Landing page: [link]. I'll post a build update every day until the Dec 8 deadline. Follow along 🙌

## 4. Daily post plan (Dec 2–8)

Replace the bracketed parts with what actually happened that day.

| Date | Post | Attach |
|---|---|---|
| **Dec 2** | Launch thread (above). | Screenshot of the landing page. |
| **Dec 3** | "Day 2: first market on Solana devnet. Created, traded, resolved, claimed, all from the SDK. [Solscan link]" | Solscan transaction link plus a terminal screenshot. |
| **Dec 3 (second post, optional)** | Poll: "Which game should the first RailBird challenges cover? 8-ball / 9-ball / 10-ball / snooker" | The poll. It costs nothing and finds your first users. |
| **Dec 4** | "Day 3: you can now create a challenge in about 10 seconds. [screen recording]. Next: letting friends back a side without installing a wallet." | A short screen recording. |
| **Dec 5** | "Day 4: one-tap betting works, no wallet install. Burner wallets are funded automatically. Try it: [demo link]. Tell me what's broken." | Demo link plus a recording. |
| **Dec 6** | "Day 5: UK Championship final today. I'm opening a live market on the match. Back a side with play money: [link]" | Link to the live market. |
| **Dec 7** | "Day 6: the result is in. Here's what happened: [users], [trades], [volume], all on-chain: [dashboard link]. Here's what broke and how I'm fixing it." | Dashboard screenshot. Report the real numbers, including bad ones. |
| **Dec 8** | "Day 7: submitted to the Solana Perps & Prediction Markets hackathon. Repo: [link]. Demo: [link]. Built on @Predict_PM_AMM. Thanks to everyone who tried it." | Demo video. |

### Extra post ideas (fill the gaps)
- "Why a match is a random walk, and why that matters for AMMs" (short explainer with one diagram)
- "Bug of the day" (build-in-public audiences love honest failures)
- "Spent 2 hours on a `Buffer` polyfill so you don't have to" (a technical tip, useful for other builders)
- Behind-the-scenes photo of your pool table or the hall where you play

## 5. Where to share besides X

- Pool and snooker subreddits and Facebook groups you already use (read their self-promo rules first)
- Your WhatsApp and Telegram pool groups. These are your most likely first users.
- The Telegram group named on the hackathon page, to show your progress to the organisers

## 6. Deploying the landing page (free, about 3 minutes)

The page lives in the `landing` folder: `index.html` plus its fonts, images and video. Deploy the whole folder. Chalkboard, the post tool in `landing/chalkboard/`, goes live with it at `/chalkboard/`.

**Option A: Netlify Drop (fastest):** go to app.netlify.com/drop and drag the `landing` folder onto the page. You get a live URL immediately.

**Option B: Vercel:** run `npx vercel` inside the `landing` folder.

**Option C: GitHub Pages:** push the repo and enable Pages for the `landing` folder.

After you have your URLs, open `landing/index.html` and fill in the `LINKS` object near the bottom (`x`, `demo`, `repo`). The buttons switch on automatically.
