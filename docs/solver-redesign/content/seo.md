# Solver page: SEO and copy

Everything here is final copy from the designs. Keep the article as real HTML text in the initial page response (server-rendered or static), not injected by JavaScript after load.

## Head

- **URL:** `/solver` (or keep the existing solver URL if it already ranks; 301 any old one). A shared board is `/solver?board=1b2ad7f6c849e035`. Set `<link rel="canonical" href="https://quindici.io/solver">` on every variant so board links don't split ranking.
- **Title:** `15 Puzzle Solver: Step-by-Step Optimal Solution | Quindici`
- **Meta description:** `Copy your sliding puzzle onto the board, check it can be solved, and follow the shortest solution one slide at a time. Free 15 puzzle solver.`
- **H1:** `15 Puzzle Solver` (one H1 per page. On the solution view the H1 stays this text; "50 moves" is a styled `<p>`.)
- Open Graph: same title and description; image = a board graphic in the retro style.

Title and description are my drafts; the rest of the copy matches the canvas.

## Hero

- Eyebrow: FREE ONLINE TOOL · OPTIMAL SOLUTIONS
- H1: 15 Puzzle Solver
- Lede: Stuck on a real sliding puzzle? Copy it onto the board below. We check that it can be solved, then walk you through the shortest way to finish it, one slide at a time.

## Article (below the tool)

### How to use the 15 puzzle solver
1. **Copy your puzzle.** Drag each tile from the tray to the square where it sits on your puzzle, or click a square and then the matching tile.
2. **Leave the gap.** Skip the empty square, or mark it with Gap goes here. Once all 15 tiles are down, the last open square becomes the gap.
3. **Check and solve.** The moment the last tile lands, we check that your board can be solved. Press Solve and follow the moves, one slide at a time.

(Mobile variant of step 1: "Tap the tile that sits on the highlighted square. The highlight moves left to right, row by row.")

### Can every 15 puzzle be solved?
No. There are about 20.9 trillion ways to arrange the tiles, and exactly half of them can never be solved by sliding. Every slide changes the order of the tiles in a predictable way, called parity, so a board that starts on the wrong side of that line stays there however long you try.

Puzzle maker Sam Loyd is said to have offered $1,000 to anyone who could fix a board with only 14 and 15 swapped. Nobody ever collected, because it can't be done.

If the solver says your board can't be solved, first check each tile. If it still fails, the tiles were probably popped out and put back in a different order. Swapping any two tiles on your puzzle makes it solvable again.

### How to solve a 15 puzzle by hand
Want to learn it yourself? Work from the top down and never undo a finished row.

- **1. Top row.** Place 1 and 2. Then park 4 where 3 belongs, bring 3 right under it, and roll both into the corner together.
- **2. Second row.** Same trick for 5 to 8: place 5 and 6, then 7 and 8 as a pair. Leave the top row alone.
- **3. Last two rows.** Go column by column: pair 9 with 13, then 10 with 14. Cycle 11, 12 and 15 around the last box.

This method always works on a solvable board, but it rarely finds the shortest route. That's what the solver is for.

### How many moves does it take?
Solved perfectly, a randomly mixed 15 puzzle usually takes around 50 to 55 moves, and no board ever needs more than 80. Solving by hand often takes well over 100. This solver searches for the shortest possible sequence, so the number it shows is the true minimum for your board.

### Questions
- **My puzzle has a picture, not numbers. Can I still use it?** Yes. Number each piece by where it belongs in the finished picture: 1 to 4 across the top row, 5 to 8 across the second, and so on, with the bottom-right square empty.
- **Which way do I slide each tile?** Each step names one tile and an arrow. Slide that tile in the direction of the arrow, into the empty square beside it.
- **Can I save or share a board?** Every board gets a code and a link. Copy either one to come back later or send it to a friend.

Facts to keep true: 16! = 20,922,789,888,000 arrangements, half solvable. The 80-move maximum is the proven "God's number" for the 15 puzzle in single-tile moves. The Loyd prize is hedged ("is said to") on purpose, since the story is disputed.

## Structured data

Add once, in the head or at the end of the body:

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      "name": "Quindici 15 Puzzle Solver",
      "url": "https://quindici.io/solver",
      "applicationCategory": "GameApplication",
      "operatingSystem": "Any",
      "offers": { "@type": "Offer", "price": "0", "priceCurrency": "USD" }
    },
    {
      "@type": "FAQPage",
      "mainEntity": [
        { "@type": "Question", "name": "Can every 15 puzzle be solved?",
          "acceptedAnswer": { "@type": "Answer", "text": "No. Exactly half of all arrangements can never be solved by sliding. If yours can't be solved, check each tile; if it still fails, swap any two tiles on the real puzzle and it becomes solvable." } },
        { "@type": "Question", "name": "How many moves does it take to solve a 15 puzzle?",
          "acceptedAnswer": { "@type": "Answer", "text": "Solved perfectly, a random 15 puzzle usually takes about 50 to 55 moves, and no position needs more than 80." } },
        { "@type": "Question", "name": "My puzzle has a picture, not numbers. Can I still use the solver?",
          "acceptedAnswer": { "@type": "Answer", "text": "Yes. Number each piece by where it belongs in the finished picture: 1 to 4 across the top row, 5 to 8 across the second, and so on, with the bottom-right square empty." } },
        { "@type": "Question", "name": "Which way do I slide each tile?",
          "acceptedAnswer": { "@type": "Answer", "text": "Each step names one tile and an arrow. Slide that tile in the direction of the arrow, into the empty square beside it." } }
      ]
    }
  ]
}
</script>
```

Only mark up questions whose answers are visible on the page. Remove the `offers` block if the solver ever stops being free.
