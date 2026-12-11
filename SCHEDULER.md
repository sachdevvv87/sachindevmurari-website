# Scheduling blog posts

Posts can be set to go live at a set time without anyone at a laptop.

## How it works

- Posts waiting to go live sit on the `scheduled` branch, in `queue/<slug>/`.
  GitHub Pages serves only `master`, so nothing in the queue is on the site.
- Every 30 minutes, `.github/workflows/publish-scheduled.yml` checks the queue.
  For each post whose `publishAt` time has passed it copies the post files in,
  adds its card at the top of the grid on `blog.html` and `index.html` (below the
  `scheduler:cards` comment), adds it to `sitemap.xml`, sets the blog page's
  "Updated" date, pushes, and removes the post from the queue.
- GitHub can start a scheduled run some minutes late. To publish what is due
  right away, open Actions, pick "Publish scheduled posts" and press Run workflow.

## Queue a post

On the `scheduled` branch, add a folder `queue/<slug>/` with:

```
queue/<slug>/publish.json
queue/<slug>/card.html        card for blog.html (same markup as the other cards)
queue/<slug>/home-card.html   card for the home page grid (optional)
queue/<slug>/site/posts/<slug>.html
queue/<slug>/site/assets/banners/<banner image>
```

`publish.json`:

```json
{ "publishAt": "2026-12-14T10:00:00+05:30", "title": "Post title", "path": "posts/<slug>.html" }
```

A time with no offset is read as India time. `path` is the post's page, used
for the sitemap.

- Move a post: edit `publishAt` in its `publish.json`.
- Cancel a post: delete its folder from the queue.
- The queue will not overwrite a file already on the site unless
  `publish.json` has `"replace": true`.

## Keep in mind

- This repo is public, so anyone who looks at the `scheduled` branch on GitHub
  can read a queued post before it goes live.
- GitHub turns off scheduled runs in a public repo after 60 days with no
  commits. Each publish counts as a commit. If it is ever turned off, the
  Actions tab shows a button to turn it back on.
