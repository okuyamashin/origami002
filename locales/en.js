// English
var LOCALES = globalThis.LOCALES || {};
LOCALES.en = {
  language: "English",
  ui: {
    title: "Origami",
    view: "3D view of the origami",
    languageLabel: "Language",
    seek: "Playback position",
    previous: "Previous step",
    play: "Play",
    pause: "Pause",
    next: "Next step",
    saveStill: "Save this step as an image",
    saveVideo: "Save video",
    saveSubtitles: "Save subtitles",
    hint: "Drag to rotate. Double-click to reset the view.",
    recording: "Recording (about {seconds} seconds). Keep this tab open.",
    videoSaved: "Video saved.",
    videoFailed: "The video could not be saved.",
    videoUnsupported: "This browser cannot save videos.",
  },
  models: {
    kabuto: {
      name: "Samurai helmet",
      finish: "The finished samurai helmet",
      steps: {
        triangle: "Fold the top corner down to the bottom corner to make a triangle",
        corners: "Fold the left and right corners down to the bottom corner",
        flapsUp: "Fold the two front flaps up to the top corner",
        horns: "Fold the tips outward to make the horns",
        frontUp: "Fold up the bottom corner, front layer only",
        brim: "Fold the edge up once more",
        backUp: "Turn over and fold up the remaining layer",
      },
    },
    petal: {
      name: "Petal fold",
      finish: "The finished petal fold",
      steps: {
        open: "Lift the corner of the front layer and let the sides open",
        flatten: "Bring the corner all the way up, press the sides to the center, and flatten",
      },
    },
    reverse: {
      name: "Inside reverse fold (crane's neck)",
      finish: "The finished inside reverse fold",
      steps: {
        open: "Open the leg, then push the tip inside so that it turns inside out",
        close: "Pull the tip up and flatten it between the front and back layers",
      },
    },
    inflate: {
      name: "Finishing (wings and body)",
      finish: "The finished crane",
      steps: {
        wings: "Fold the front and back wings outward",
        inflate: "Pull the wings apart at the base to puff up the body",
      },
    },
  },
};
