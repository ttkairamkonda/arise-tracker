# ARISE

Turn goals into daily quests. No build step: GitHub Pages serves these files as they are.

## Let others join (once)
1. Push these files, open the live site and sign in.
2. **Settings, Let others join** (or **People, Database rules**): copy your rules, paste them in Firebase (Realtime Database, Rules), Publish, reload. Paste them again when an update adds a feature that needs them.
3. **People, Google Drive saving**: enable the Drive API and check that the app is published, so members can save in their own Drive.
4. **People, Turn on email alerts**: copy the script into Google Apps Script and paste its link back.

New people sign up with Google and ask to join. You get an email and approve or decline in **Settings, People**.

## Where data lives
| Who | Quests and journal | In your Firebase |
|---|---|---|
| You | Your browser and your private cloud space | Yes |
| Approved people | Their browser and a hidden app folder in their own Google Drive | Access record, and a friend card if they use Friends |
| Approved, with automatic sync switched on by you | Their browser and their private cloud space | Yes |

- Google gives browser apps about an hour of Drive access per tap. After that, changes stay on the device until the person taps the cloud at the top.
- A friend card holds name, level, rank, stars, streak, days cleared, weekly XP, last active day and invite code. No goals, quests or journal.
- `C.rules` in `core.js` makes the database rules. The database enforces them.
- As the Firebase project owner you could open synced data in the Firebase console. You cannot open anyone's Drive folder.
- AI keys stay in each person's browser. Journal text goes to the AI only if that person ticks the box.

## Files
| File | What it does |
|---|---|
| `core.js` | Game rules, starter ideas, database rules |
| `app.js` | Screens, saving, sign-in, sync, AI |
| `icons.js` | Icons (Lucide, ISC license) |
| `notify.gs` | Email alert script. Runs in your Google account, not on the site |
| `marathon-plan.local.js` | Your paid plan. Ignored by git; do not upload or share it |
| `test.js` | `node test.js` |

## Rules of the game
- XP = minutes x effort. 60% of a day's quests clears the day. Tiny versions count.
- A missed quest is smaller next time and grows back as it gets done. Yesterday's miss can return as a small second chance.
- Extra rounds: up to two per quest, worth less each time. The second waits for a neglected goal.
- Side quests come from parts of life the person did not pick, about four days a week.
- A shield covers one missed day. Earn one every 7 cleared days, up to 2. XP and rank never go down, except when you untick something.
- After rank S, every 15,000 XP is a star with a new reward. Hours per area become mastery: Starter, Regular, Skilled, Strong, Expert, Master, Legend.
