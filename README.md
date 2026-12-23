![Lantern: Let there be flight.](public/assets/img/og-image.jpg)

# Lantern

> **Let there be flight.**

A relaxing paper-lantern game, built with three.js. It's dusk in the school's assembly hall. Choose a paper and a shape, watch it build itself into a lantern, and tap it to float it round the hall. Then light another. There's no score, no timer and nothing to unlock.

There are three lanterns (Barrel, Box and Star) and nine papers: lined, graph, newspaper and six colours. Each colour gives its own light, and you can have up to 12 lanterns at once.

A lantern goes away from where you touch it, so tap its left side and it goes right. Every tap lifts it too. Leave it and it sinks very slowly until it rests on the floor, still lit. If it hits a wall it falls, gently, until you tap it to catch it.

| | Touch | Mouse | Keyboard |
| --- | --- | --- | --- |
| Push a lantern | Tap it | Click it | Arrow keys |
| Look round the hall | Drag | Drag | A / D |
| Light another | The + button | The + button | Space or N |
| Switch to the next lantern | The two arrows | The two arrows | E |
| Pause / take a screenshot | Buttons, top right | Buttons, top right | P or Escape / C |
| Mute | Button, top left | Button, top left | M |

The arrow keys push the last lantern you touched or chose: ↑ sends it away from you and ↓ brings it back. Lanterns drift apart rather than touch, and the one you've just lit moves aside before the next is built. A thirteenth lantern takes the place of the one that has rested longest. To put them all out, pause.

It belongs with [Whoosh](https://github.com/trovster/whoosh) and [Crumple Zone](https://github.com/trovster/crumple-zone): the same school, after hours.

## Development

Use Node 24 (`.nvmrc`). Run `npm ci`, then `npm run dev`. `npm test` checks how lanterns float, fall and are caught, the shapes, and ten minutes of random taps. `npm run build` type-checks and builds `dist/`.

Add these to the URL to jump to a view:

- `?shape=barrel|box|star` and `?paper=lined|graph|news|red|orange|yellow|green|blue|pink` choose for you.
- `?at=float` skips the building.
- `?lanterns=12` starts with that many lit.
- `?touch` shows the hints for touch on a computer.
- `?stats` shows the frame rate and what each lantern is doing.

`window.game` is available in development.

## How it works

- `src/sim/`: the shapes, the hall and the lanterns in it. It doesn't use three.js and runs on a fixed 60 Hz step, so tests can replay it exactly.
- `src/game/`: the papers (`Papers.ts`), a lantern (`LanternView.ts`), the hall (`HallView.ts`), the controls, the synthesised sound, vibration, and the camera and game loop (`Game.ts`).

A lantern is one row in `src/sim/Shapes.ts`: how many sides it has, how wide it is at each height and how it floats. One routine rolls the flat sheet into a tube and gives it that shape, so to add a lantern, add a row.

The hall is painted in Whoosh's daytime colours, and only the light makes it dusk. That's why a red lantern can turn a wall red. Every lantern is a real light, and each one makes every pixel dearer to draw. If a device can't keep up, the game draws fewer pixels.

## GitHub Pages

The workflow in `.github/workflows/pages.yml` tests, builds and deploys the game on every push to `main`. Set the repository's Pages source to **GitHub Actions**.

The logo, icons, launch images and social card are described in [docs/artwork.md](docs/artwork.md). Licences are in `public/assets/licenses/`.
