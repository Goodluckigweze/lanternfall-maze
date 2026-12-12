# lanternfall-maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Goodluckigweze/lanternfall-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Goodluckigweze/lanternfall-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

LANTERNFALL is a maze game about a lantern that punishes wrong turns. You descend 12 procedurally generated floors, each one wider and darker than the last. On every floor you find the brass key, unlock the gate, and reach the teal exit stair before your light dies. A dead end costs 6 percent of your light and shrinks what you can see. Braziers and oil flasks feed the flame back. Chalk marks, a once per floor thread that draws your way back, and a hammer for cracked wall shortcuts change the route you take. From floor 4 the Warden patrols the corridors, and getting caught costs light and sends you back to the entry stair. The map fills in only where your lantern has carried you, and every run is timed and counted in steps, dead ends, and light left.

## Run it

```
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. No build step and no network needed. A plain static server works too, for example `python3 -m http.server --directory game 8080`.

Controls: arrow keys or WASD to move, click an explored cell to walk there, C for a chalk mark, T for the thread, H to break a cracked wall you are facing, R to restart the floor, M for sound.

---
<sub>Entered on [make.fun](https://make.fun/?ref=j5snvn0z&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
