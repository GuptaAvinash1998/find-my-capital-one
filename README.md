# Capital One ATM & Branch Finder

A Vite + React application for locating Capital One ATMs and branches on an interactive Leaflet map.

The app fetches ATM and branch data through a Supabase edge function proxy, then renders location markers and details in the browser.

## Features

- Interactive Leaflet map with custom ATM and branch markers
- Filter locations by ATMs, branches, or show all
- User geolocation support for centering the map
- Location popups with address and hours
- Toast notifications for load and geolocation errors

## Key files

- `src/pages/Index.tsx` — main map page and location UI
- `src/integrations/supabase/client.ts` — Supabase client initialization
- `supabase/functions/nessie-proxy/index.ts` — edge function proxy to the Nessie API
- `vite.config.ts` — Vite configuration for the React app

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a `.env` file with your Supabase values:

   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-public-anon-key
   ```

3. Run the development server:

   ```bash
   npm run dev
   ```

## Build

```bash
npm run build
```

## Preview

```bash
npm run preview
```

## Testing

```bash
npm run test
```

## Notes

The repo currently uses a Supabase function to proxy requests to the Nessie ATM/branch API, so the app does not call the third-party API directly from the browser.
