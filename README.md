# MechaForge

### Engineering in Motion.

MechaForge is an experimental, photorealistic automotive web experience designed to transform individual mechanical components into a fully assembled truck through cinematic, scroll-driven animation.

## Project Vision

- Photorealistic 3D visualization
- Highly detailed mechanical components
- Mechanically accurate assembly and disassembly
- Seamless, scroll-driven animations
- Cinematic lighting and camera movements
- Physically realistic materials and reflections
- Immersive, full-screen experience
- Premium automotive-grade visual quality

## Objective

To push the boundaries of modern web development by combining advanced rendering techniques, mechanical precision, and interactive visual storytelling.

## Project Status

The scroll-driven studio is available as a local web experience.

## Run locally

Use Node.js 22.12 or later.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. The live 3D experience requires WebGL 2.

- Scroll down to follow the camera around the truck as it assembles. Scroll back up to reverse the shot and the assembly.
- Drag to orbit. Pinch, Ctrl-scroll, or use `+` and `-` to zoom.
- Select a component to read about it. Scroll while its details are open to zoom toward it.
- Select a cab door and choose **Sit in the driver’s seat**. Drag to look toward either live side mirror. Select **Exit cab** or press Escape to return outside.

```sh
npm run build
npm run preview
```

The production build is a static site in `dist/`.

## Assets

The truck geometry is authored in Three.js. The following Poly Haven assets are available under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

- [Small Hangar 01](https://polyhaven.com/a/small_hangar_01) by Sergej Majboroda supplies the photographic surroundings and HDR reflections.
- [Garage Floor](https://polyhaven.com/a/garage_floor) by Jenelle van Heerden adds close-range concrete detail.
- [Rusty Metal 04](https://polyhaven.com/a/rusty_metal_04) by Amal Kumar supplies oxidation, color, and roughness variation for cast powertrain parts.
- [Studio Small 09](https://polyhaven.com/a/studio_small_09) by Sergej Majboroda provides fallback environment lighting.

## Developer

Suraj Singh
