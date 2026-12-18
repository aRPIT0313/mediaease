# Build fix v2

- Marked `app/robots.ts` as `force-static` and `revalidate = false` for Next.js static export.
- Applied the same static configuration to `app/sitemap.ts` to prevent the same metadata-route export issue from appearing next.

The TypeScript check and Playwright suite still need to be rerun on the target Windows environment.
