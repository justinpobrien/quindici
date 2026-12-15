# 15 Puzzle Solver: Step-by-Step Optimal Solution | Quindici

Copy your sliding puzzle onto the board, check it can be solved, and follow the shortest solution one slide at a time. Free 15 puzzle solver.

URL: https://quindici.io/solver/

An interactive tool: boards are entered and solved in the browser. A board can also be opened directly with `/solver/?board=<code>`, where the code is 16 hex digits in reading order and 0 is the gap (for example `/solver/?board=1b2ad7f6c849e035`).

Stuck on a real sliding puzzle? Copy it onto the board below. We check that it can be solved, then walk you through the shortest way to finish it, one slide at a time.

## How to use the 15 puzzle solver

1. **Copy your puzzle.** Drag each tile from the tray to the square where it sits on your puzzle, or click a square and then the matching tile.
2. **Leave the gap.** Skip the empty square, or mark it with Gap goes here. Once all 15 tiles are down, the last open square becomes the gap.
3. **Check and solve.** The moment the last tile lands, we check that your board can be solved. Press Solve and follow the moves, one slide at a time.

## Can every 15 puzzle be solved?

No. There are about 20.9 trillion ways to arrange the tiles, and exactly half of them can never be solved by sliding. Every slide changes the order of the tiles in a predictable way, called parity, so a board that starts on the wrong side of that line stays there however long you try.

Puzzle maker Sam Loyd is said to have offered $1,000 to anyone who could fix a board with only 14 and 15 swapped. Nobody ever collected, because it can't be done.

If the solver says your board can't be solved, first check each tile. If it still fails, the tiles were probably popped out and put back in a different order. Swapping any two tiles on your puzzle makes it solvable again.

## How to solve a 15 puzzle by hand

Want to learn it yourself? Work from the top down and never undo a finished row.

### 1. Top row

Place 1 and 2. Then park 4 where 3 belongs, bring 3 right under it, and roll both into the corner together.

### 2. Second row

Same trick for 5 to 8: place 5 and 6, then 7 and 8 as a pair. Leave the top row alone.

### 3. Last two rows

Go column by column: pair 9 with 13, then 10 with 14. Cycle 11, 12 and 15 around the last box.

This method always works on a solvable board, but it rarely finds the shortest route. That's what the solver is for.

## How many moves does it take?

Solved perfectly, a randomly mixed 15 puzzle usually takes around 50 to 55 moves, and no board ever needs more than 80. Solving by hand often takes well over 100. This solver searches for the shortest possible sequence, so the number it shows is the true minimum for your board.

## Questions

### My puzzle has a picture, not numbers. Can I still use it?

Yes. Number each piece by where it belongs in the finished picture: 1 to 4 across the top row, 5 to 8 across the second, and so on, with the bottom-right square empty.

### Which way do I slide each tile?

Each step names one tile and an arrow. Slide that tile in the direction of the arrow, into the empty square beside it.

### Can I save or share a board?

Every board gets a code and a link. Copy either one to come back later or send it to a friend.

## Pages

- [Daily puzzle](https://quindici.io/)
- [Free play](https://quindici.io/?mode=free)
- [15 puzzle solver](https://quindici.io/solver/)
- [Leaderboard](https://quindici.io/leaderboard/)
