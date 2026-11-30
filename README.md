# Noctimals

Noctimals is a browser-based 3D dark-sky simulator of Beach 97th Street in Rockaway, Queens, paired with a live neighborhood Night Light Report for any address on Earth. It gives students, residents, and local groups a place to test how outdoor lighting choices affect coastal streets, nearby wildlife, and the night sky — and turn local readings into community outreach.

[Play Noctimals](https://noctimals-csc.vercel.app/)

## Try the Rockaway 3D Simulator & Boardwalk Challenge

1. **Explore & retrofit fixtures:** Pan across Beach 97th Street in real-time 3D, test **Shield all** and **Dark-sky** presets, or place upgraded floodlights and low, louvered **Path bollards** (`4.0%` upward light) along the boardwalk to watch visible stars recover overhead.
2. **Play the Boardwalk Challenge:** Open **Play** (the existing lighting is saved automatically as the starting baseline), make a 10 p.m. plan for storefront closing times and fixture settings, and test whether you can keep at least two counters open, retain at least 75% of original path lighting, and cut modeled light cues at the sea turtle nest by at least 25%.
3. **Watch coastal wildlife:** Follow close-ups and trails for coastal and nocturnal species — including a Virginia opossum foraging along sloped dunes with 5-toed paw prints, loggerhead hatchlings emerging from a 3D nest beside their mother, piping plovers, commuting bats, sphinx moths, horseshoe crabs, and eastern fireflies.

## Check Your Own Block: Live Night Light Report

Open the crescent-moon **Night Light Report** button in the top bar (or click **Try Rockaway**) to inspect real-world conditions for any neighborhood:

- **NASA VIIRS radiance & Bortle 1–9 starfield preview:** Compares a natural dark-sky Milky Way view side-by-side against what local skyglow washes out overhead.
- **Tonight's Sky Window (Open-Meteo):** Live evening sunset/darkness window, cloud cover, and moon illumination.
- **Local context (OpenStreetMap & iNaturalist):** Nearby parks, schools, and libraries, mapped streetlamps, and Research-Grade wildlife observations recorded within 5 km (with conservation status badges), alongside human sleep/glare and upward energy-waste summaries.
- **Explain & Rally with Gemini:** Generates a plain-language summary grounded in those exact local readings and drafts an editable, non-promotional outreach note tailored to neighbors, a school eco-club, a community board, or local shops.

## Run locally

Serve the repository from a local HTTP server to run the 3D simulator (requires no account or API key):

```sh
python -m http.server 8000
```

Open `http://localhost:8000` in a WebGL 2 browser. To also run the `/api/night-light` serverless endpoint locally, run `npx vercel dev` (you can supply `GEMINI_API_KEY` in `.env` or enter a temporary Gemini key directly in the report dialog).

## What the model measures

The 3D scene estimates illuminance at a path marker, visible stars above the modeled skyline, upward light fraction, and illustrative wildlife responses based on published ecological studies. Storefront profit uses a fictional sales model. Satellite radiance in the Night Light Report reflects ~500 m monthly composites rather than individual street-level fixtures.

The in-app **About** tab documents the field studies, datasets, asset credits, and model assumptions. The intro photograph is credited to Holly Jean Dolan.

## CSC Winter Sparkathon

Noctimals builds on an earlier 3D beach and lighting sandbox. For the **CSC Winter Sparkathon**, we expanded Noctimals from a local Rockaway sandbox into a community dark-sky toolkit:

- Built the live **Night Light Report** (`/api/night-light` + `assets/night-light.js`) integrating NASA VIIRS satellite radiance, side-by-side Bortle 1–9 Milky Way starfield previews, Open-Meteo tonight's sky window, OpenStreetMap community landmarks, iNaturalist Research-Grade wildlife cards, and **Gemini** neighborhood explanations plus customizable community outreach notes.
- Added the custom-sculpted **Virginia opossum** (with terrain-sloped posture and 5-toed paw prints), **mother loggerhead & 3D egg nest**, placeable dark-sky **Path bollards**, multi-species street trees and Shore Front Parkway planters, collision-free sidewalk NPC paths, and constant-light-budget WebGL optimizations for smooth 60 FPS playback.
