# origami002

[日本語](README.md) | English

An experiment: can a 3D simulation explain how to fold origami?

From a single description of the folds, this project generates a still image for each step and one continuous video from the flat square to the finished model.

**Try it: https://okuyamashin.github.io/origami002/?lang=en**

| [Paper crane](https://okuyamashin.github.io/origami002/model.html?model=crane&lang=en) | [Samurai helmet](https://okuyamashin.github.io/origami002/model.html?model=kabuto&lang=en) | [Rabbit](https://okuyamashin.github.io/origami002/model.html?model=rabbit&lang=en) | [Butterfly](https://okuyamashin.github.io/origami002/model.html?model=butterfly&lang=en) |
|---|---|---|---|
| ![The finished paper crane](output/crane_finish.png) | ![The finished samurai helmet](output/kabuto_finish.png) | ![The finished rabbit](output/rabbit_finish.png) | ![The finished butterfly](output/butterfly_finish.png) |
| 17 steps | 7 steps | 15 steps | 9 steps |

## Watch the rabbit song

A video that folds the rabbit in time with a Japanese song whose lyrics are the folding instructions (YouTube). Watch until the end to see the rabbit run away.

[![The origami rabbit next to a real rabbit running through a meadow](song/thumbnail_plain.png)](https://youtu.be/bmEkI0DNRJ8)

## What you can do

- Pick a model from the catalog and play the folding sequence, or move through it step by step.
- Drag to rotate the paper at any moment. Double-click or double-tap to reset the view.
- Save any step as a PNG, the whole sequence as a video (MP4 or WebM, depending on the browser), and the subtitles as WebVTT.
- Switch between Japanese and English.

## Running it

Open `index.html` in a browser. There is nothing to build or install. The browser must support WebGL.

To run the tests you need Node.js:

```bash
node test.js
```

The tests check the shapes during folding as well as the finished ones: the paper must not stretch, tear, or pass through itself beyond set limits.

## How it works

Everything on screen, in the still images, and in the video is drawn from the same function, which turns a point in time into a 3D scene.

- **Simple folds** are computed from data: a fold line and the point you hold. The program splits the paper, works out which layers move, and rotates them.
- **Complex folds** (squash, petal, and inside reverse folds, and collapsing the paper into a triangle) have their own geometry, written for each model.
- **Curved paper** (the crane's body and the butterfly's wings) is simulated in advance on a fine triangle mesh. The page plays back the result.

It is written in plain JavaScript with WebGL and uses no libraries.

## Files

| File | Purpose |
|---|---|
| `index.html`, `catalog.js` | First page: the catalog |
| `model.html`, `main.js` | Folding page: timing, playback, and export |
| `render.js`, `pattern.js` | 3D drawing, fold lines, and arrows; paper patterns |
| `fold.js` | Simple folds |
| `crane.js`, `kabuto.js`, `rabbit.js`, `rabbit-finish.js`, `butterfly-base.js`, `butterfly.js` | The four models |
| `petal.js`, `reverse.js`, `inflate.js` | Early prototypes, now used by the crane. Each can still be opened, for example `model.html?model=petal` |
| `inflate-mesh.js`, `butterfly-mesh.js` | Triangle meshes for the simulations |
| `simulate-inflate.js`, `simulate-butterfly.js` | The simulations. Running them with Node.js rewrites `inflate-data.js` and `butterfly-data.js` |
| `language.js`, `locales/` | Language selection and all text |
| `output/` | Exported images, videos, and subtitles |
| `song/` | The script that makes the rabbit song video, its subtitles, and thumbnails. The video itself is not in the repository; remaking it needs the song and the closing clip, which are kept elsewhere |
| `test.js`, `version.js` | Tests, and version stamps for published files |

## Languages

The images and videos contain no text, so the same files work in every language. The text is kept in `locales/`, and each video has a subtitle file per language.

To add a language, copy `locales/en.js`, translate it, and add it to `index.html`, `model.html`, and `test.js`. The tests report missing translations.

## Before publishing

After changing any JavaScript, CSS, `locales/` file, or finished image, run:

```bash
node version.js
```

Then commit `index.html` and `model.html` too. This updates the version stamps on the file names they load, so that browsers do not mix old and new files.

## Limitations

- The complex folds are written for these models and cannot be reused for others as they are.
- The crane's body and the butterfly are approximations. The paper stretches or shrinks by up to about 2.7% and 2.6%, and layers inside the crane's body overlap slightly.
- Paper stiffness, how hard the paper is pulled, and the wing angles were chosen by eye, not measured from real paper.
- The butterfly's head is held in place by the program. Whether friction would hold it, as in real paper, is not simulated.
- When the rabbit's rump is opened, the paper bends along a single line instead of curving smoothly.
