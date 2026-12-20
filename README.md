# AirShare

AirShare is a lightweight, real-time file-sharing web app built with vanilla JavaScript and Supabase. Upload files from any device and share them instantly.

**Live demo:** https://airsharebyshaheersultan.netlify.app/

## Features

- Drag-and-drop and file picker uploads (up to 50 MB)
- Live file list powered by Supabase Realtime
- File downloads and deletion
- Dark and light themes
- QR button for sharing the page URL with another device

## Tech Stack

HTML, CSS, JavaScript, Supabase (Storage, PostgreSQL, Realtime), Netlify

## Setup

1. Create a free project at [supabase.com](https://supabase.com).
2. Open the SQL Editor and run `supabase-setup.sql`. It creates the `files` table, enables Realtime, and creates the public `uploads` storage bucket with its policies.
3. Add your project URL and anon key to `supabase-config.js`.
4. Open `index.html` in your browser, or deploy the folder to Netlify.

## Project History

AirShare was first built with an Express and Socket.IO backend hosted on Railway. After the hosting trial ended, I migrated the backend to Supabase (Storage, Postgres and Realtime), which removed the need for a separate server.

Original version: _link coming soon_

## Known Limitations

- Public insert and delete access is for demo purposes only. Production use would need authentication and per-user policies.
- Deleted files may only disappear from the list after a page refresh.
- The QR button shares the current page URL, so use the deployed URL when sharing across devices.