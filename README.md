# TimeFreeze Watch

**Y2K Tech edition by Praneel P**

TimeFreeze Watch helps students plan study tasks, time a focus session and review what they finished.

## Run locally

Keep `index.html`, `style.css` and `script.js` together. Open `index.html` in a modern browser and select **Open watch**. No installation or build step is required.

For consistent browser storage, run `python3 -m http.server 8000 --bind 127.0.0.1` in the project folder and visit [localhost:8000](http://localhost:8000).

## Try the 10-second demo

1. Under **Study Tasks**, add “Review notes”.
2. Select **10s Demo** and press **Start**.
3. Press **Freeze Time**. The watch display stops while the focus timer keeps counting down.
4. Press **Resume Time** to sync the watch with your local time and record the freeze.
5. When the timer reads **COMPLETE**, check off the task. Open **History** to see the task, focus session and freeze session, newest first.

For a longer session, select a preset or choose **Custom** for 1–90 minutes. Use **Pause** to take a break, **Resume** to continue or **Reset** to return to the selected duration. The speaker button toggles sound effects.

## Saved data

The app uses browser local storage for tasks, statistics, activity history, timer and freeze state, and sound preferences. Refresh the same page to restore progress. Data stays in the current browser profile and does not sync across devices. **Clear History** removes activity entries after confirmation while keeping tasks and statistics. Clearing site data removes all saved progress.
