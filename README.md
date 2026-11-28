# Noctimals

Noctimals is a browser-based 3D simulation of nighttime lighting at Beach 97th Street in Rockaway, Queens. It gives students a place to test how lighting choices affect a boardwalk, nearby wildlife, and the night sky.

[Play Noctimals](https://noctimals.vercel.app/)

## Try the Boardwalk Challenge

1. Open **Play**. The existing lighting is saved as the starting baseline automatically; there is no separate baseline run.
2. Make a plan for 10 p.m. Set storefront closing times and change the entrance lamp's color or brightness. Use **Place or move a light** to try another fixture.
3. Test your plan. Keep at least two counters open, retain at least 75% of the original path lighting, and reduce the modeled light cue at the hatchling nest by at least 25%.
4. Each completed night becomes the comparison point for the next day. Turn on animal trails to see how different animals travel through the scene.

## Run locally

Serve the repository from a local HTTP server. From the repo root, run the following if you have Python 3.

```sh
python -m http.server 8000
```

Open `http://localhost:8000` in a WebGL 2 browser. The core simulation requires no account or API key. An internet connection is needed for the optional embedded real-location map.

## What the model measures

The game estimates light at a path marker, visible stars above the modeled skyline, and wildlife responses under the selected settings. Hatchling and flight routes are illustrative. The number of stars depends on the modeled viewpoint and conditions. Storefront profit uses a fictional sales model.

The in-app **About** section documents the field studies, datasets, asset credits, and model assumptions. The intro photograph is credited to Holly Jean Dolan.

## Global AI Builder's Challenge

Noctimals builds on an earlier 3D beach and lighting sandbox. During the event, the project added guided challenge comparisons, wildlife trails, and placeable floodlights, and improved lighting and close-up performance.

Codex assisted with implementation and debugging. Checks included placing and dimming a floodlight in the browser, toggling animal trails, and testing the challenge after changing lighting. The simulation runs on explicit rules in the browser.
