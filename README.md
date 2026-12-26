# ARISE

Daily missions for several goals, an 18 week marathon plan and a journal, run like a game. No build step: open `index.html`, or host the folder on GitHub Pages.

## First run
1. Open the app and answer the setup questions. Data from the old version in the same browser and web address is brought in by itself.
2. Settings, AI coach: paste a free Google AI Studio key (default model `gemini-helium`) or a Groq key (`openai/gpt-oss-120b`).
3. Marathon: if the plan is not already loaded, import `marathon-plan.local.js` once.

## Turn on private sync (about 5 minutes, once)
The old version read and wrote one shared database path with no sign-in. This one keeps your data under your own Google account.

1. Firebase console, project `arise-458dd`, Authentication, Sign-in method: enable **Google**.
2. Authentication, Settings, Authorized domains: add the domain you host on, for example `ttkairamkonda.github.io`.
3. Upload the new files, open the hosted app and sign in from Settings. If your old cloud data is readable, it is copied over now.
4. Check that your journal and rank are there, then click Export backup.
5. Realtime Database, Rules: replace everything with `database.rules.json` and publish. **Until you do this, the old data stays as exposed as it is today.**
6. Realtime Database, Data: delete the old `arise` node.

If step 3 says the cloud refused access, publish the rules first. Your old data then comes from the browser that used the old app.

## Files
| File | What it does |
|---|---|
| `core.js` | Game rules: XP, streaks, schedule, migration, AI checks |
| `app.js` | Screens, saving, sync, coach |
| `style.css`, `index.html` | Look and shell |
| `sw.js`, `manifest.webmanifest`, `icon.png` | Offline use and Add to Home Screen |
| `marathon-plan.local.js` | Your paid plan. Ignored by git on purpose; do not upload it to a public repo |
| `database.rules.json` | Paste into Firebase |
| `test.js` | `node test.js` |

## Rules of the game
- XP = minutes x effort (light 0.6, steady 1, hard 1.4). It is recomputed from what you logged, so re-ticking earns nothing.
- Finish 60% of a day's missions to clear its gate and extend the streak. Minimum versions count.
- One shield covers a missed day. Earn one every 7 cleared days, hold up to 2. Paused days and rest days are neutral. You never lose XP or rank.
- Missions can be ticked up to 7 days late. The journal has no limit.
