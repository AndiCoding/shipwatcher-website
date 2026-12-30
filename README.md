# Shipwatcher website

The site at shipwatcher.app. Plain HTML and CSS with two small scripts; there is no build step. The files in `public/` are exactly what gets published.

## Pages
- `/` (`public/index.html`): overview, scroll-driven menu bar demo, developer trust & status legend, Free vs. Full pricing, and FAQ.
- `/buy/` (`public/buy/index.html`): 1-device ($5 launch / $19 regular) and 5-device ($10 launch / $29 regular) Polar checkout front door, licensing guarantees, free trial info, and a built-in sales panic switch.
- `/help/` (`public/help/index.html`): lost licence key, moving/freeing a device, receipts & VAT invoices, refunds, install steps, permissions/offline grace, and support email.
- `/terms/` (`public/terms/index.html`): plain-English software licence terms, privacy note, and 14-day refund policy.
- `/404.html` (`public/404.html`): styled not-found page.

## Run and test
```
npm ci             # test tools only
npm start          # http://localhost:4173, with the same headers as on Azure
npm test           # needs Google Chrome installed; takes a free port, or PORT if set
npm run share      # redraws public/images/share.png after a change to the headline or the run list
```

CI runs `npm ci` and `npm test` on every pull request and on pushes to `main` (`.github/workflows/ci.yml`).

## Editing
- The site is dark only. Its colors are the variables at the top of `style.css`; color means status, as in the app.
- The content policy allows no `style` attributes or inline scripts, and no cookies or external requests.
- The run list on `/` is plain HTML showing the finished state. `scroll.js` ties it to the scroll position: nothing moves unless the visitor scrolls.
- The finished page shows, with nothing pinned, without JavaScript, with reduced motion, with text at about 125% or larger, and in windows that are too low for the list and a text or narrower than 350px.
- There are two hero buttons on `/`, of which one shows: `Download for Mac` on Mac/other, and `See pricing` for Windows, phones and tablets (chosen by `device.js`).
- A test keeps links to GitHub out of `public/`.

## Pausing sales (panic switch)
To pause new licence purchases without updating the app:
1. Set both products to draft in Polar (never delete the License Keys benefit, as that revokes existing keys).
2. In `public/buy/index.html`, change `<html lang="en" data-sales="open">` to `<html lang="en" data-sales="paused">`.

Existing licence keys and the Free tier continue working normally.

## Updating live links before launch
When the live Polar checkout links, public download repository, or support address are finalized, update them in:
- `public/buy/index.html` (the two Polar checkout button `href`s and `#trial` download link)
- `public/index.html` (hero `Download for Mac` button and footer/FAQ Polar portal links)
- `public/help/index.html`, `public/terms/index.html`, `public/404.html` (Polar portal URL and support email)
- `tests/site.spec.js` (`ALLOWED_EXTERNAL` and `mac.href` if the hero CTA points directly to a `.dmg`)

## Publishing
The site runs on Azure Static Web Apps (Free plan), and `.github/workflows/ci.yml` publishes `public/` when the tests pass:
- `main` becomes the live site.
- A pull request gets a preview, with its address in a comment. Anyone with the address can open it. It is removed when the pull request closes.

The repository secret `AZURE_STATIC_WEB_APPS_API_TOKEN` holds the site's deployment token. DNS for shipwatcher.app is at Cloudflare, with "DNS only" records.

To undo a change, revert it on `main`.

## Licenses
The heading font is Barlow Condensed, under the SIL Open Font License (`public/fonts/OFL.txt`).
