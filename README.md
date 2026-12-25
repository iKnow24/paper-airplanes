# 10,000 paper airplanes

I made Opus 5.6 crash 10,000 paper airplanes so I could win one throw.

![White paper planes crash all over a hangar floor, then the yellow winner flies over them](docs/film.gif)

A simulator folds a sheet of letter paper, throws it, and measures how far it goes. It throws 500 planes, keeps the ones that went furthest, changes their folds a little, and goes again. After 20 rounds that's 10,000 crashes and one plane you can print and fold.

| Round | 1 | 2 | 3 | 5 | 8 | 12 | 20 |
|---|---|---|---|---|---|---|---|
| Average distance (ft) | 5 | 10 | 17 | 23 | 27 | 31 | 32 |

**In the simulator:** the winner, plane #6,914, averages 35 feet over 300 throws. The classic dart averages 23 with its best setup.

**With real-life mess added** (drafts, bent noses, floppy paper, folds that spring open): 20 feet against 18 indoors, and the winner takes 2 out of 3 throws. [See how](#real-life-mode).

**In real life:** not thrown yet. I'll add the result here, even if it loses.

## Fold the winner

Print [fold it.pdf](fold%20it.pdf) at 100%. It has the winner and the classic dart, with numbered fold lines and steps.

## Run it

There is nothing to install on a Mac, since `jsc` comes with macOS. The 10,000 flights take under 10 seconds.

```
alias jsc=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
jsc -m tests.js
jsc -m run.js > run-data.js
jsc -m math.js
jsc -m run-real.js > real-data.js
```

The last one is the real-life test and takes about 2 minutes.

The run uses a fixed seed (the date, 2026-12-25), so you get the same 10,000 planes and the same winner. Change `seed` in `run.js` to get your own.

## How it works

- **Folding:** every fold cuts the sheet into flat pieces and flips some of them over. The weight, balance and wing shape all come from where the paper ends up.
- **Flying:** each wing is split into strips. The simulator works out lift, drag, stalling and spin for each strip, in 3D, a thousand times a second.
- **Throwing:** every throw is a little different in speed, aim and tilt, and the wings are slightly crooked, because people aren't robots.
- **Picking a winner:** one lucky throw doesn't count. The 60 longest flights each got 300 more throws, and the best average won.

Claude Opus 5.6 wrote the simulator. The search that finds the winner is an evolutionary algorithm, not a neural network.

## The math

These are the numbers for the winner, plane #6,914, as it leaves your hand at 8.5 m/s. `math.js` prints them for both planes.

**1. Weight.** Folding never adds or removes paper, so every plane weighs one sheet of 75 g/m² paper.

```math
m = 0.2159 \times 0.2794 \times 75 = 4.52 \text{ g} \qquad W = mg = 0.0444 \text{ N}
```

**2. Balance point.** Every folded piece is cut into triangles. The balance point is the average of their centers, counted by weight. How hard the plane is to spin comes from the same triangles.

```math
x = \frac{\sum m_i x_i}{\sum m_i} = 5.9 \text{ cm behind the nose}
```

**3. Wing shape.** The folds leave a wing area $S$ of 122.4 cm², a wingspan $b$ of 14.59 cm and wing tips $h$ that stand up 1.5 cm. Upright tips make a wing act a little longer than it is.

```math
AR = \frac{b^2}{S}\left(1 + 1.2\frac{h}{b}\right) = \frac{14.59^2}{122.4}\left(1 + 1.2 \times \frac{1.5}{14.59}\right) = 1.95
```

**4. Lift.** Short wings make less lift for each degree of tilt. The slope is

```math
a = \frac{2\pi AR}{2 + \sqrt{AR^2 + 4}} = \frac{2\pi \times 1.95}{2 + \sqrt{1.95^2 + 4}} = 2.56 \text{ per radian}
```

and the lift at an angle $\alpha$ is

```math
C_N = a \cdot \sin\alpha \cdot \cos\alpha + k \cdot \sin^2\alpha
```

The $k$ part is extra lift from air curling over the edges of short wings (0.70 here, 2.2 for the dart). At 5° this gives 0.23. Around 18.5° the wing stalls, and the lift fades into that of a flat plate, $1.3 \cdot \sin\alpha$.

How much does it need? The air pushes with $\frac{1}{2}\rho V^2 S = 0.5 \times 1.2 \times 8.5^2 \times 0.01224 = 0.530$ N, so holding up the plane takes

```math
C_N = \frac{0.0444}{0.530} = 0.084
```

which is a tilt of about 2°.

**5. Drag.** Air rubs on both sides of the wing. The Reynolds number says how smooth that flow is, using the average wing length $c$ from front to back.

```math
Re = \frac{Vc}{\nu} = \frac{8.5 \times 0.0839}{0.000015} = 47{,}500
```

```math
C_f = 2 \times \frac{1.328}{\sqrt{Re}} \times 1.25 + 0.006 = 0.0212
```

The 1.328 is the textbook value for a smooth flat plate. The 1.25 and 0.006 are my allowance for thickness, edges and folds. That makes $0.0212 \times 0.530 = 0.0113$ N of friction on the wings, a quarter of the plane's weight.

**6. Flying.** The wings, tips and body are 14 strips. Each one feels its own speed, because a spinning plane moves faster at the tips. Add up every push $F$ and every twist $\tau$, then take a tiny step, 1,000 times a second:

```math
v \leftarrow v + \frac{F}{m}\Delta t \qquad \omega \leftarrow \omega + \frac{\tau - \omega \times I\omega}{I}\Delta t \qquad x \leftarrow x + v\Delta t
```

The flight ends when any corner touches the floor.

**7. Does that make sense?** A throw is worth a certain height. Yours starts at 1.75 m, and the speed adds the rest.

```math
H = h + \frac{V^2}{2g} = 1.75 + \frac{8.5^2}{2 \times 9.81} = 5.43 \text{ m}
```

The winner averages 10.8 m, so it gets 2.0 m forward from each meter of height. The dart gets 1.3. A paper glider built for long flights reached 8.8 [in a wind tunnel](https://www.cst.nihon-u.ac.jp/research/gakujutu/61/pdf/K3-57.pdf), so the simulator isn't asking for anything impossible.

**8. Evolution.** Each new plane mixes the folds of two good ones, then about half of its folds get a random nudge. The nudges shrink every round.

```math
\text{fold} = A + (B - A)\,t + \text{nudge} \qquad \text{nudge size} = 0.2 \times 0.86^{\text{round}}
```

The best 70 of each 500 become parents. Old scores lose 3% a round, so one lucky throw can't lead forever.

## Real life mode

The 10,000 flights happened in still air, with stiff paper and folds that stay put. `real.js` takes that away. Every throw gets a different plane and different air, picked at random from these ranges.

| What goes wrong | How it's worked out | Range |
|---|---|---|
| **Wind** | The wings feel $v - w$ instead of $v$. Gusts fade in and out | Indoors 0 to 0.4 m/s, [measured in 20 rooms](https://aivc.org/sites/default/files/airbase_2877.pdf). Outdoors 1.1 to 2.3 m/s, a light breeze |
| **Bent nose** | The front 10 mm turns by $\theta$ and pushes with $\frac{1}{2}\rho V^2 A \cdot 1.5 \cdot \sin\theta$ | Typically 10° for the dart. 5.5° for the winner, whose nose has 7.3 layers instead of 4 |
| **Paper that flexes** | Lift bends each wing up until the paper pushes back as hard | Paper stiffness from half to double my estimate |
| **Folds that spring open** | The body opens, the tips lean out, the back edge loses some of its bend, and you set the V by eye | 5 to 20° a side, 0 to 25°, 0 to 50%, and 6° either way |
| **Unknown drag** | Friction is multiplied by a random number | 0.9 to 1.9 |

**How far the paper bends.** One sheet has a stiffness of

```math
B = \frac{E t^3}{12(1 - 0.3^2)} = \frac{3 \times 10^9 \times 0.0001^3}{12 \times 0.91} = 0.00027 \text{ N m}
```

A wing bends at its crease and along its length. With 0.739 m of paper layers at the crease, 0.230 m in the wing and a 7.3 cm wing, each N m of twist bends it by

```math
\frac{0.02}{0.00027 \times 0.739} + \frac{0.073 / 4}{0.00027 \times 0.230} = 394 \text{ radians}
```

So a 1 gram weight sitting 3 cm out on the wing would bend it 7°. The 0.02 m is how stiff a crease is compared to the sheet, about [200 times the thickness](https://arxiv.org/abs/1404.1243).

**Why drag goes up to 1.9.** That wind tunnel glider had a lowest drag of 0.0685 at a Reynolds number of 12,300. My formula gives 0.0359 there, and 0.0685 / 0.0359 = 1.9.

### Does the winner still win?

Average distance in feet over 2,000 throws each. Both planes get the same luck.

| | Winner | Classic dart | Winner goes farther |
|---|---|---|---|
| Perfect world | 35.5 | 23.4 | 100% of throws |
| Indoor air | 35.4 | 22.7 | 100% |
| Outdoor breeze | 33.0 | 13.3 | 99% |
| Unknown drag | 30.9 | 21.9 | 100% |
| Bent nose | 30.9 | 22.6 | 90% |
| Paper that flexes | 30.5 | 23.1 | 83% |
| Folds that spring open | 25.9 | 20.1 | 87% |
| **Everything, indoors** | **20.1** | **18.1** | **66%** |
| **Everything, outdoors** | **16.7** | **13.7** | **74%** |

Yes, but indoors its lead drops from 12 feet to 2.

- **Drag isn't the weak spot.** I tried 200 random guesses for the drag and lift numbers. The winner had the better average in all 200 with nothing else wrong, and in 199 with everything wrong indoors.
- **Paper stiffness is.** With the floppiest paper in my range, the dart wins by a hair: 17.7 feet to 17.3. If the winner's thick nose bent as easily as the dart's, it would be almost a tie: 18.3 to 17.6.
- **The ranking only half holds.** I used to say here to trust the ranking of the planes more than the exact feet. For 200 planes picked at random, the order in a perfect world and in real life matches 0.69 out of 1, so good planes stay good. For the 60 finalists it's 0.1, which is close to a shuffle. The winner drops to 50th of those 60, though only 4 feet separate the first from the last.

## What it still leaves out

- **I haven't measured any of this.** The ranges are my best guesses around published numbers. I found no measured stiffness for copy paper, and the crease numbers come from plastic film.
- **No wind tunnel.** The lift and drag are still textbook formulas, with a wide range around them.
- **Crumpled wings, damp paper and bad throws** aren't in there.

Throwing the real planes is the test that counts.

## What's in here

| Path | What it does |
|---|---|
| `sim.js` | Folding, flying and the search |
| `run.js`, `run-data.js` | The official run and its result |
| `real.js` | Wind, bent noses, flexing paper, springy folds and unknown drag |
| `run-real.js`, `real-data.js` | The real-life test and its result |
| `math.js` | Prints the numbers in the math section |
| `tests.js` | 19 checks, such as "no paper disappears" and "a plane never gains energy" |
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
