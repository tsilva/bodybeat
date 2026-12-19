<p align="center">
  <img src="logo.png" alt="Bodybeat — a sweeping figure framed by lime and lilac motion arcs" width="280" />
  <br />
  <!-- repo-tagline:start -->
  <strong>🎵 Move your hands to the beat ⚔️</strong>
  <!-- repo-tagline:end -->
</p>

<p align="center">
  <a href="https://github.com/tsilva/bodybeat/actions/workflows/ci.yml?query=branch%3Amain"><img src="https://img.shields.io/github/actions/workflow/status/tsilva/bodybeat/ci.yml?branch=main&amp;label=CI" alt="CI workflow status on main" /></a>
  <a href="https://github.com/tsilva/bodybeat/actions/workflows/production-delivery.yml?query=branch%3Amain"><img src="https://img.shields.io/github/actions/workflow/status/tsilva/bodybeat/production-delivery.yml?branch=main&amp;label=Deploy" alt="Production delivery workflow status on main" /></a>
  <a href="https://github.com/tsilva/bodybeat/blob/main/README.md"><img src="https://img.shields.io/badge/Node.js-22.18%2B-blue" alt="Node.js 22.18+" /></a>
  <a href="https://github.com/tsilva/bodybeat/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue" alt="MIT license" /></a>
</p>

<p align="center"><a href="https://bodybeat.tsilva.eu">Live Demo</a></p>

Bodybeat is a webcam rhythm game. Your left and right hands steer red and blue
sabers. Slice matching arrows in time with the music.

**Development MVP.** Real-player tracking, movement comfort, and timing still
need validation.

## Play

1. Open the demo and choose **Take a look at the stage** to preview the 72-second
   Neon Pulse track without camera access.
2. Choose **Play**, allow the camera, and keep both hands visible. Slice in the
   direction of each arrow. Red follows your left hand and blue your right.
3. Land three practice cuts with each hand. The song starts after a three-second
   count-in. Finish it to see accuracy, combo, and your personal best.

Play needs a webcam and a browser with hardware acceleration and WebGPU in
module workers. Use a clear, well-lit space. Camera frames and scores stay on
your device. Settings lets you disable usage analytics.

## Try locally

Use Node.js 22.18 or later and pnpm 10.33.0.

```sh
git clone https://github.com/tsilva/bodybeat.git
cd bodybeat
pnpm install --frozen-lockfile
pnpm dev --port auto
```

Open the printed URL. See [local setup](docs/DEVELOPMENT.md#local-setup) for
browser requirements and troubleshooting.

## Further reading

- [Controls, scoring, and tracking recovery](docs/PLAYING.md)
- [Development and deployment](docs/DEVELOPMENT.md)
- [Verification](docs/testing.md) and [tracking fixtures](tests/README.md)
- [Track authoring](docs/CONTENT.md), [brand assets](public/brand/README.md), and
  [third-party notices](docs/THIRD_PARTY.md)

## License

[MIT License](LICENSE).
