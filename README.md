# Shipwatcher website

The page for shipwatcher.app. The app itself is at https://github.com/AndiCoding/Shipwatcher. Plain HTML and CSS with two small scripts; there is no build step. The files in `public/` are exactly what gets published.

## Run and test
```
npm ci             # test tools only
npm start          # http://localhost:4173, with the same headers as on Azure
npm test           # needs Google Chrome installed; takes a free port, or PORT if set
npm run share      # redraws public/images/share.png after a change to the headline or the run list
```

CI runs `npm ci` and `npm test` on every pull request and on pushes to `main` (`.github/workflows/ci.yml`).

## Editing
- The page is dark only. Its colors are the variables at the top of `style.css`; color means status, as in the app.
- The content policy allows no `style` attributes or inline scripts.
- The run list is plain HTML in `index.html`, showing the finished state. `scroll.js` ties it to the scroll position: the list stays in place while the feature texts pass, and its runs go from queued through one failure to all passed. Nothing moves unless the visitor scrolls. The story is the `PLAN` table in `scroll.js`; its last state must match the HTML.
- The finished page shows, with nothing pinned, without JavaScript, with reduced motion, with text at about 125% or larger, and in windows that are too low for the list and a text or narrower than 350px.
- There are two buttons, of which one shows: the Mac download, and "See it on GitHub" for Windows, phones and tablets (chosen by `device.js`).

## The app's repository address
When it changes, replace it here and in:
- `public/index.html` (the download and GitHub buttons and the "How to install it" link)
- `tests/site.spec.js` (the `REPO` constant, which checks every GitHub link on the page and in `404.html`)

The download button points to `releases/latest/download/Shipwatcher.dmg`, so every release needs a file with that name. "How to install it" ends in `#download`, so renaming that heading in the app's README breaks it.

## Publishing
The site runs on Azure Static Web Apps (Free plan), and `.github/workflows/ci.yml` publishes `public/` when the tests pass:
- `main` becomes the live site.
- A pull request gets a preview, with its address in a comment. Anyone with the address can open it. It is removed when the pull request closes.

The repository secret `AZURE_STATIC_WEB_APPS_API_TOKEN` holds the site's deployment token (Azure portal: the site, then Manage deployment token). DNS for shipwatcher.app is at Cloudflare, with "DNS only" records.

To undo a change, revert it on `main`.

## Licenses
The heading font is Barlow Condensed, under the SIL Open Font License (`public/fonts/OFL.txt`).
