# Canvas Plus — Landing Page

Marketing landing page for [usecanvascalc.com](https://usecanvascalc.com), a free grade dashboard for Canvas LMS students.

## What's on the page

- **Hero**: 3,400 dots on a live ocean form the user count, then a globe, then a what-if grade. The slider sets the tide
- **Product**: a scroll-driven tour of the gradebook, planner and notes
- **Setup and FAQ**: on the beach, between two shorelines
- **Closing call to action**

## Stack

Plain HTML, CSS and JS. No framework, no build step.

- `ocean.js`: the WebGL2 engine (ripple simulation, shoreline shader, dots). Knows nothing about the page
- `main.js`: dots, chapters, tide level and the product tour
- `grades.js`: grade maths, kept in sync with the app
- `land.js`: world map mask from cobe (MIT)
- `components/`: GSAP and the Geist font, served locally

Without WebGL2 the page falls back to a plain gradient. Reduced-motion settings are respected.

## Local development

Serve the folder (`python3 -m http.server`) and open it in a browser. Opening `index.html` from disk will not load the scripts.

## Deployment

Hosted on Vercel, auto-deploys on every push to `main`.

To deploy manually:
```bash
npx vercel --prod
```

## Links

- Live site: [about.usecanvascalc.com](https://about.usecanvascalc.com)
- App: [usecanvascalc.com](https://usecanvascalc.com)
- GitHub: [github.com/sahajkhandelwal1/use-canvas-calc](https://github.com/sahajkhandelwal1/use-canvas-calc)
