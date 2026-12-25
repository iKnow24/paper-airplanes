# 10,000 paper airplanes

I made Opus 5.6 crash 10,000 paper airplanes so I could win one throw.

![White paper planes crash all over a hangar floor, then the yellow winner flies over them](docs/film.gif)

A simulator folds a sheet of letter paper, throws it, and measures how far it goes. It throws 500 planes, keeps the ones that went furthest, changes their folds a little, and goes again. After 20 rounds that's 10,000 crashes and one plane you can print and fold.

| Round | 1 | 2 | 3 | 5 | 8 | 12 | 20 |
|---|---|---|---|---|---|---|---|
| Average distance (ft) | 5 | 10 | 17 | 23 | 27 | 31 | 32 |

**In the simulator:** the winner, plane #6,914, averages 35 feet over 300 throws. The classic dart averages 23 with its best setup.

**In real life:** not thrown yet. I'll add the result here, even if it loses.

## Fold the winner

Print [fold it.pdf](fold%20it.pdf) at 100%. It has the winner and the classic dart, with numbered fold lines and steps.

## Run it

There is nothing to install on a Mac, since `jsc` comes with macOS. The 10,000 flights take under 10 seconds.

```
alias jsc=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
jsc -m tests.js
jsc -m run.js > run-data.js
```

The run uses a fixed seed (the date, 2026-12-25), so you get the same 10,000 planes and the same winner. Change `seed` in `run.js` to get your own.

## How it works

- **Folding:** every fold cuts the sheet into flat pieces and flips some of them over. The weight, balance and wing shape all come from where the paper ends up.
- **Flying:** each wing is split into strips. The simulator works out lift, drag, stalling and spin for each strip, in 3D, a thousand times a second.
- **Throwing:** every throw is a little different in speed, aim and tilt, and the wings are slightly crooked, because people aren't robots.
- **Picking a winner:** one lucky throw doesn't count. The 60 longest flights each got 300 more throws, and the best average won.

Claude Opus 5.6 wrote the simulator. The search that finds the winner is an evolutionary algorithm, not a neural network.

## What it leaves out

Wind, bent noses, paper that flexes in the air, and folds that spring open. The drag numbers are textbook estimates, not wind tunnel measurements. Trust the ranking of the planes more than the exact feet.

## What's in here

| Path | What it does |
|---|---|
| `sim.js` | Folding, flying and the search |
| `run.js`, `run-data.js` | The official run and its result |
| `tests.js` | 12 checks, such as "no paper disappears" and "a plane never gains energy" |
| `sheet/` | Makes the print-and-fold PDF |
| `film/` | Draws the video in WebGL and makes its sound from the simulated crashes |

<details>
<summary>Make the PDF and the video yourself (Mac, needs Chrome, Python 3 and Xcode's command line tools)</summary>

```
python3 sheet/pdf.py "fold it.pdf"

cd film
jsc -m sound.js | tail -1 | base64 -d > audio.wav
python3 render.py
swiftc -O encode.swift -o encode
./encode film.mp4 570
```

</details>

Made by [Sharan Santharam](https://sharansantharam.com), aerospace engineering at UCF, with [Claude Code](https://claude.com/claude-code). MIT license.
