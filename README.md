# carlosnunez

Personal portfolio and blog at https://andmecarlos.com/, built with Hugo and PaperMod.

## Local development

On Windows, from PowerShell in the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/hugo.ps1 dev
```

Run `npm install` first. This installs or uses the pinned Hugo in `.tools/hugo/hugo.exe`.
Use `build` instead of `dev` to generate `.tools/build`.

On macOS or Linux, with `make`, `curl`, and `tar` installed:

```sh
npm install
make setup
make dev
```

Open http://localhost:1313. Stop the server with Ctrl+C.
Setup installs the Hugo version pinned in `.hugo-version` into `.tools/hugo`.
The PaperMod theme is included in this repository; no submodule setup is needed.
Node.js is required for the ASCII background and the tools page. Installation also applies the local fish-spacing and koi-marking adjustments to the pinned Asciify version; review `scripts/patch-asciify-ocean.cjs` when upgrading it.

### Tools and components

The instruments at `/tools/` are Svelte components in `totem/`, built with
[TOTEMui](https://totem.iltim.as/) (MIT). `npm install` compiles them into
`static/totem/`, which git ignores. After an edit:

```sh
npm run totem         # once
npm run totem:watch   # on every save, next to the dev server
```

Use them in any post:

```md
{{< tool "netcode" >}}
{{< totem ui="Fader" label="GAIN" value=70 om="label value scale" >}}
```

`/tools/components/` shows all 44 components with a shortcode to copy, and
`/tools/examples/` runs TOTEMui's own demos.

### Compare with production

Development mode includes drafts. To preview with production settings and no drafts:

```sh
make preview
```

On Windows:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/hugo.ps1 preview
```

Open http://localhost:1313. Local preview URLs use localhost. For production URLs,
use `make build` or the Windows `build` task. All local tasks keep their cache
and generated pages under `.tools/`.

Matching Git commits alone does not establish that Cloudflare is serving the same
build. Check the latest successful production deployment's commit, production
branch (`master`), build command, and `HUGO_VERSION` in the Pages dashboard.
For direct uploads, check which generated directory was uploaded.

## Build

```sh
make build
```

Local output goes to `.tools/build`. Cloudflare Pages builds the site from source
and publishes to `public/`, which is ignored by git.
Edit site settings in `hugo.yml` and posts in `content/Posts/`.

## Cloudflare Pages

In the Pages project's build settings, use:

| Setting | Value |
| --- | --- |
| Framework preset | Hugo |
| Build command | `hugo --gc --minify` |
| Build output directory | `public` |
| Root directory | Leave blank (repository root) |

Set the environment variable `HUGO_VERSION` to the version in `.hugo-version`
(currently `0.147.7`) for both production and preview builds. Cloudflare does
not read `.hugo-version`, so update the dashboard whenever you change it.
Node comes from `.nvmrc`; Pages runs `npm install` automatically, which applies
the Asciify patch.

The local `make build` command writes to `.tools/build`; use the command above
when Pages is configured to publish `public`.

Reference: https://developers.cloudflare.com/pages/framework-guides/deploy-a-hugo-site/

### Upload with Wrangler

```sh
npx wrangler login
make build
npx wrangler pages deploy .tools/build --project-name YOUR_PAGES_PROJECT
```

Replace `YOUR_PAGES_PROJECT` with your existing Cloudflare Pages project name.
Upload the fresh `.tools/build` output. Check authentication with
`npx wrangler whoami`.
