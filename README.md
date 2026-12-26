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
- **Deleting:** people use Settings, My data, Delete my account. It clears their device, their Drive folder, their friend card and their record here. You can delete anyone in Settings, People. Another device they used keeps its copy until it is erased there.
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

## How the week is planned
- Daily habits (protein, sleep, meditation) are on all seven days. They never rotate.
- Training is placed fresh each week in `C.training`: runs first, then strength, flexibility, cardio and the long meditation.
- No strength on a long run day, no leg day the day before one, no two leg days in a row, and one day without runs or weights whenever possible.
- Four or more strength days split into upper body and legs. Fewer are full body.
- The marathon plan's own weekly strength slot becomes one of your strength days. Strength drops to 3, 2, then 1 day in the last three weeks.
- Days a person chooses are kept. Session length bends first, and a day that is still too full is reported.

## Rules of the game
- A quest is finished when it is **done**, when **time** is spent, or when a **number** is logged. Only time counts toward your free minutes.
- A session (deep work, study, workout) can hold tasks inside it. They give XP but add no time.
- Goals have a measure: a total (money), a value (body weight, a lift), a best (longest run), hours a week, times a week, a sleep average or a calm score. Their steps tick themselves.
- Calm score out of 100: practice 70, sleep 15, movement 15, over the last 14 days.
- A week is "on plan" at 80% of what was planned. Every Monday the coach reviews it and suggests one small change per goal.
- 60% of a day's quests clears the day. A missed quest is easier next time and grows back.
- Coins: day cleared 10, five cleared days in a week 40, goal step 30, level 20, rank or star 150. Spend them in your own reward shop.
- A shield covers one missed day. After rank S, every 15,000 XP is a star.
