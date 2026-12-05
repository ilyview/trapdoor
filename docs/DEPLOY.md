# Publishing Trapdoor to GitHub Pages

Everything is already in the repo: the workflow (`.github/workflows/pages.yml`), the PWA config and the
relative `base: './'` (works under any repo name). Nothing has been pushed yet.

The local branch is `build/trainer`. The workflow deploys from `main`, so push the branch to `main`.

```sh
# 1. Create the public repo and push the current branch to its main.
gh repo create trapdoor --public --source . --remote origin
git push -u origin build/trainer:main

# (If the repo already exists:  git remote add origin git@github.com:<owner>/<repo>.git
#  then run the push above.)

# 2. Enable Pages with the "GitHub Actions" source (once).
gh api -X POST repos/{owner}/{repo}/pages -f build_type=workflow
#  {owner}/{repo} are filled in by gh from the current repo. If Pages already exists, use -X PUT.

# 3. The push in step 1 triggers the workflow. To re-run it later:
gh workflow run pages.yml
gh run watch
```

If step 1's push finished before Pages was enabled, the first run fails at configure-pages. Re-run it with
`gh workflow run pages.yml` after step 2.

The site appears at `https://<owner>.github.io/<repo>/` (for the name above: `https://<owner>.github.io/trapdoor/`).

CI runs `npm test` and `npm run build` only. Run `npm run test:e2e` locally before pushing.

## Brand assets and cheat sheets

- Icons and the share image come from the Canva masters in `design/brand/` (`icon-master.png`, `og-master.png`).
  `npm run icons` resizes them into `public/icons/*`, `public/favicon.ico` and `public/og.png`.
- The A4 cheat sheets are rendered from the opening data with `npm run sheets` into
  `public/print/cheatsheets/<openingId>.pdf` (Explore links to them). Re-run it after changing an opening.
  The PDFs and `og.png` are deployed but not precached by the service worker.

## TODO before sharing links

- [x] **Absolute `og:image`.** Done: `https://ilyview.github.io/trapdoor/og.png`. Link previews (Facebook, Slack, X, iMessage…) ignore relative image URLs. Once the
  Pages URL is known, change the tag in `index.html` from `./og.png` to the absolute URL, following the pattern
  `https://<owner>.github.io/<repo>/og.png` (for the repo name above: `https://<owner>.github.io/trapdoor/og.png`).
  Add `<meta property="og:url" content="https://<owner>.github.io/<repo>/" />` at the same time.
