# Healthy Living

A personal healthy living app for phone and laptop. It starts with a short questionnaire, turns your answers into daily targets, and gives you a quick daily log and progress charts.

**Your data stays on your device.** Everything is saved in your browser's local storage. Nothing is sent to a server, and nothing personal is stored in this repository.

## What it does

| Area | What you get |
| --- | --- |
| Questionnaire | 7 short screens: about you, goals, activity, food (including veg and non-veg days), sleep, mind and well-being, health notes |
| My plan | Daily calories (Mifflin-St Jeor), water, workout days and minutes, steps, sleep, mindful minutes (no calorie cuts for under-18s or anyone underweight), one habit a week picked from your answers, and a daily reminder you add to your phone's calendar |
| Voice | **Tell me about your day**: tap Say it and talk ("I slept 7 hours, had 2 idlis with sambar for breakfast, walked 30 minutes, drank 8 glasses of water, felt good"). The app fills in meals, sleep, water, activity, steps, mindful minutes, mood, energy, stress, connection, weight and one good thing, then shows a **Check and save** screen where you untick or fix anything before it goes in. Say "yesterday" and it goes to yesterday. "2 more glasses" adds to what is logged |
| Today | Logging streak, a quick catch-up when you missed yesterday, quick-add bar (water, meal, mindful minutes, habit), meals typed in plain words with calorie estimates, water, activity, steps, sleep, mood, energy, stress, mindful minutes, connection, one good thing, weight, notes |
| Your week | A short summary of each finished week (Sunday to Saturday) at the top of Progress: what went well, one thing worth a look, your weight trend, and links in your own data such as mood after a good night. Today tells you when a new one is ready |
| Progress | 7 and 30 day stats, streaks, and charts for weight, sleep, mood, energy, stress, calories, activity and steps |
| Settings | Export CSV for analysis, backup and restore (to move devices), units (US or metric), update answers, delete data |

## Use it

Open the GitHub Pages link: https://chandrukk.github.io/healthy-living/

- **iPhone:** open in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open in Chrome, tap the menu, then **Install app**.
- **Laptop:** open the link in any browser. Phone and laptop keep separate data in V1. Use Settings, Download backup and Restore backup to move data between them.

## Run locally

No build step. From the repo folder:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Files

- `index.html`: page shell and tab bar
- `app.js`: questionnaire, plan engine, daily log, charts, export
- `voice-parse.js`: reads a spoken recap of the day into log fields with simple rules (same approach as Kids Planner)
- `tests/voice-parse.test.js`: parser checks, run with `node tests/voice-parse.test.js`
- `insights.js`: the weekly summary, worked out on the device
- `tests/insights.test.js`: its checks, run with `node tests/insights.test.js`
- `tests/foods.test.js`: calorie estimator checks, run with `node tests/foods.test.js`
- `foods.js`: food table (about 220 Indian and Western foods) and the calorie estimator
- `styles.css`: phone-first layout with a laptop sidebar, light and dark mode
- `sw.js`, `manifest.webmanifest`, `icons/`: installable app, offline support and updates

**Releasing:** raise `APP_VERSION` in `app.js` and `VERSION` in `sw.js` together. Phones only pick up changes when `sw.js` changes.

## Voice entry and privacy

Voice uses the browser's built-in speech recognition (the same one the keyboard mic uses; on iPhone that's Apple's, on Android and Chrome it's Google's). The words are then read on your phone by `voice-parse.js`, with no AI service and no server. If your browser has no speech recognition, tap the box and use the mic on your keyboard instead. Nothing is saved until you tap **Save to log**, and what you said is also kept in Notes unless you untick it.

## How the weekly summary decides what to say

- A week needs 3 logged days, and an average needs 4 days with a value.
- Calories only use days with every main meal logged, so a half-logged day never looks like eating less.
- A pattern compares days with and without something over up to 12 weeks. It needs 5 days on each side, a difference that matters, and a Welch's t-test at the 1% level. Links are not proof of cause.

## Insights notebook (data science)

`notebooks/healthy_living_insights.ipynb` reads your exported CSV and shows logging completeness, 7-day trends, correlations (for example sleep vs mood), with/without comparisons (active days, mindful minutes, connecting with someone, veg days) and weight pace.

1. In the app: **Settings > Export CSV**.
2. Put the CSV in `notebooks/` (it is git-ignored, so it never gets committed).
3. `pip install pandas matplotlib jupyter`, then open the notebook and run all cells. Google Colab works too: upload both files.

## CSV columns (for data science)

`date, weight_kg, water_glasses, activity_type, activity_minutes, steps, sleep_hours, sleep_quality, mood, energy, stress, mindful_minutes, connected (1 yes, 0 not yet, blank not answered), good_thing, habit_done, veg_day, calories_total, meal1..meal4, meal1_kcal..meal4_kcal, meal1_food..meal4_food, meal_note, notes, activities (every activity that day, e.g. Yoga 20 min; Walking 30 min)`

`activity_minutes` is the day's total and `activity_type` is the longest activity.

## Disclaimer

General wellness targets from standard formulas, not medical advice. If you have a health condition, confirm targets with your doctor.
