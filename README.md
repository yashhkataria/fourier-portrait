# Fourier portrait

Upload a photo and get it back as a single equation. Watch N climb from 1 to 10,000 as a loop turns into a face, then share it with a link.

**[Try it live](https://fourier-portrait.fourier-portrait.workers.dev)**

![A photo being uploaded and redrawn by one equation, first as N rises from 1 to 10,000, then by rotating circles](docs/demo.gif)

- **Your photo stays with you.** Everything runs in your browser. Sharing saves only the equation.
- **One line, one equation.** The whole portrait is a single closed curve, `z(t) = Σ cₖ e^(2πikt)`.
- **Play with N.** Run it from 1 to 10,000, drag the slider, or watch the circles draw it.
- **Works anywhere.** Phone, tablet or desktop, in light or dark mode.

## What N does

N is how many harmonics the equation uses. Each one adds a pair of circles turning at its own speed, one in each direction.

![The same portrait at N = 1, 10, 50, 200, 800 and 10,000](docs/n-values.png)

Most of the likeness arrives early. This portrait is within 0.5% of the original line at N = 859, and under 0.01% at N = 10,000. The error is the root-mean-square distance between the two curves, divided by the spread of the original.

**Draw it with circles** follows the pen instead: each circle rides on the edge of the one before, and the last one holds the pen.

![The circles halfway through drawing a portrait](docs/create.png)

## On a phone

![The home page and a shared portrait at two values of N, in dark mode on a phone](docs/phone.png)

## Run it on your computer

You need [Node.js 24](https://nodejs.org).

```sh
git clone https://github.com/yashhkataria/fourier-portrait.git
cd fourier-portrait
npm install
npm run dev
```

Open the address it prints, usually <http://localhost:5173>. Sharing works locally too: portraits are saved in a `.data` folder instead of the database.

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the app and reloads as you edit |
| `npm test` | Runs the tests |
| `npm run build` | Checks the types and builds the site into `dist` |
| `npm run preview` | Serves the built site |
| `npm run deploy` | Puts the site online |

To open the app on your phone, run `npm run build`, then `npm run preview -- --host`, and visit the network address it prints. Browsers only allow several CPU cores on secure addresses, so generating is slower that way than on the real site.

## Put it online

The site runs on [Cloudflare Workers](https://workers.cloudflare.com), and the free plan is enough. Create a Cloudflare account first, then:

```sh
npx wrangler login
npx wrangler d1 create fourier-portrait
```

Put the `database_id` it prints into `wrangler.jsonc`, then:

```sh
npm run deploy
```

That builds the site, sets up the database and prints the public address. Run it again to publish changes.

What the free plan allows:

- Around 8,000 saved portraits, at about 60 KB each in a [500 MB database](https://developers.cloudflare.com/d1/platform/limits/). When it is full, new shares fail but existing links keep working.
- [100,000 requests a day](https://developers.cloudflare.com/workers/platform/limits/). Pages, images and models do not count towards it.
- The app limits each address to about six shares a minute. Cloudflare enforces this loosely, so short bursts can get through.

## How it works

1. **Find the face.** [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/guide) locates the eyes, brows and lips, and separates the person from the background.
2. **Find the lines.** A small neural network, [informative-drawings](https://github.com/carolineec/informative-drawings), decides where an artist would put a line. Eyes, brows and lips are drawn from the landmarks, because they decide whether a portrait looks like someone.
3. **Make it one line.** Every stroke is thinned to a single pixel. The shortest possible joins link separate strokes, and just enough lines are retraced for an [Euler circuit](https://en.wikipedia.org/wiki/Eulerian_path) to exist. That gives one closed route over everything.
4. **Find the equation.** The route becomes 32,768 points, and a fast Fourier transform turns those into the coefficients `cₖ`. The pen moves slower around the eyes and mouth, so they get more of the equation's precision.
5. **Draw it.** Evaluating the sum up to N gives the picture. From about N = 128 the joins between strokes fade out, as if the pen were lifted.

The equation is the only thing that leaves steps 1 to 4, which run in a background worker and in the page. A test makes sure of it.

| Folder | Contents |
| --- | --- |
| `src` | The two pages, the background worker and the drawing code |
| `shared` | The equation, its file format and the link preview image |
| `server`, `migrations` | Saving, reading and deleting portraits, and the database table |
| `public/models` | The three models, served by the site itself |

## Sharing and privacy

- A shared portrait is about 45 KB of numbers. The photo is never uploaded.
- Anyone with the link can see the drawing. Links are random and are not listed anywhere.
- Whoever shares a portrait can delete it, from the same browser they shared it with. The link stops working at once.

## Best results

Use a clear, well-lit photo of one face. Busy backgrounds, group photos and very curly hair come out messier.

## Credits

The example is NASA's portrait of astronaut Eileen Collins, which is in the public domain. NASA does not endorse this project. Models, fonts and libraries are listed in [THIRD_PARTY.md](THIRD_PARTY.md).

[MIT licence](LICENSE)
