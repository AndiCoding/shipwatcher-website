# Shipwatcher website

The page for shipwatcher.app. The app itself is at https://github.com/shipwatcher/Shipwatcher. Plain HTML and CSS with one small script; there is no build step. The files in `public/` are exactly what gets published.

## Run and test
```
npm ci             # test tools only
npm start          # http://localhost:4173, with the same headers as on Azure
npm test           # needs Google Chrome installed; takes a free port, or PORT if set
npm run share      # redraws public/images/share.png after a change to the headline or the harbor
```

CI runs `npm ci` and `npm test` on every pull request and on pushes to `main` (`.github/workflows/ci.yml`).

## Editing
- Colors of the harbor drawing are the `f-` (fill) and `s-` (stroke) classes in `style.css`. The content policy allows no `style` attributes or inline scripts.
- Put `class="solid"` on new parts of the drawing: the tests fail if text lies on them.
- The note under the button has one wording per device (`data-note` in `index.html`, chosen by `device.js`).
- The run list on the crane is `public/images/run-list-light.png` and `-dark.png`: 720 x 582 pictures from the app's tests, shown at 360 x 291. Replace them with new ones of the same size; do not scale or retouch them.

## The app's repository address
When it changes, replace it here and in:
- `public/index.html` (the two "Watch on GitHub" buttons)
- `tests/site.spec.js` (the `REPO` constant, which checks every GitHub link on the page and in `404.html`)

## Going live (not set up yet)
Nothing is deployed yet.
1. Create an Azure Static Web App (app location `public`, no build) and a workflow that deploys from `main`.
2. Point shipwatcher.app at it (DNS at Cloudflare).

## First release
- Add to `staticwebapp.config.json` a `routes` entry that sends `/download/mac` with status 302 to the newest `.dmg` on GitHub Releases, and `/download/windows` the same when it exists.
- Make downloading the main button, matching the visitor's computer, with a visible link to the other one.
- Update the texts that say it is not out yet.

## Licenses
The heading font is Barlow Condensed, under the SIL Open Font License (`public/fonts/OFL.txt`).
