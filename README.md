This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Tracker checks and publishing

Use Node 22. Run `npm ci`, then `npm run check` for the regression suite, publisher and extension builds, and the Next.js production build. GitHub Actions runs the same check. The tests use fixtures and do not need Notion credentials.

- Encounter rules and persistence live in `lib/damageRules.ts`, `lib/getNextTurnOptions.ts`, and `lib/persistence/`.
- The roster route uses `packages/notion-sync/src/roster.ts` to read linked trainers. `lib/mergeNotionRoster.ts` updates existing participants by Notion ID and preserves encounter progress during battle. An incomplete sync is discarded.
- Settings shows where moves and abilities came from and when they were loaded. The app can use its bundled reference files if Notion is unavailable.
- Use `npm run publish:data` with `.env.example` as a configuration reference. Publishing writes both files to `public/pokemon-tabletop/versions/<version>/` before switching `manifest.json`. Publish the manifest and its complete version directory together. Keep prior version directories while consumers can still hold their manifests. The original root catalog files provide the bundled fallback and support older consumers.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
