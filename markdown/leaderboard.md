# Leaderboard - Quindici

Today's Quindici daily leaderboard and this week's totals.

URL: https://quindici.io/leaderboard/

Today's scores and this week's totals load live in the browser. This page explains how scores are calculated.

## How the score works

score = 1000 × precision × pace

precision = (par ÷ moves)²

pace = ½ + ½ × 2^(−seconds ÷ (3 × par))

**Par is the true minimum.** Every daily board is solved optimally ahead of time, so 1000 needs a perfect solve at instant speed.

**Moves matter most.** Precision is squared. At 41% over par it has already halved your score.

**Time can only halve it.** Pace loses half of its remaining bonus every 3 seconds per par move and never falls below 50%.

**Hints cost 3 moves.** Pausing hides the board.

## Pages

- [Daily puzzle](https://quindici.io/)
- [Free play](https://quindici.io/?mode=free)
- [15 puzzle solver](https://quindici.io/solver/)
- [Leaderboard](https://quindici.io/leaderboard/)
