# Third-party materials

The application uses React and Vite (MIT), Three.js (MIT), TypeScript (Apache-2.0), and TensorFlow.js core/converter/WebGPU packages (Apache-2.0). Their complete licenses accompany installed packages. The pnpm lockfile fixes dependency resolution.

MoveNet SinglePose Lightning v4 is provided by Google under Apache License 2.0. The official model card describes 192×192 RGB int32 input and 17 body keypoints. Download provenance and per-file SHA-256 values are saved at `public/models/movenet/provenance.json`; the license is included alongside the model.

Sources:

- https://www.tensorflow.org/hub/tutorials/movenet
- https://storage.googleapis.com/movenet/MoveNet.SinglePose%20Model%20Card.pdf
- https://tfhub.dev/google/tfjs-model/movenet/singlepose/lightning/4
- https://github.com/tensorflow/tfjs/tree/master/tfjs-backend-webgpu

Neon Pulse audio and the legacy SVG album art are original development assets created for this repository. The current `public/content/neon-pulse/cover.png` is original AI-generated artwork created for Bodybeat with OpenAI image generation. Beat Saber screenshots supplied the visual direction for the red/blue arena; no screenshots, logos, audio, or game assets from Beat Saber are distributed with the app. The soundtrack remains a development placeholder and is not described as Suno output.
