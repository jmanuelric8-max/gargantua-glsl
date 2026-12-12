# Gargantua GLSL — Relativistic Black Hole Raytracer

**Gargantua GLSL** is a zero-library, real-time relativistic black hole raytracer written in pure **WebGL2** and **GLSL ES 3.00** shaders. Inspired by *Interstellar*, it numerically integrates photon null geodesics in a Schwarzschild spacetime metric to render gravitational lensing, Einstein rings, a Keplerian FBM accretion disk with relativistic Doppler beaming, and a multi-pass HDR Gaussian Bloom pipeline at 60 FPS.

**Live Demo:** [https://jmanuelric8-max.github.io/gargantua-glsl/](https://jmanuelric8-max.github.io/gargantua-glsl/)

## Physics & Shader Pipeline

1. **Null Geodesic Integration (`js/blackholeShader.js`):** Each pixel launches a photon ray integrated via adaptive stepping using the relativistic effective acceleration $\vec{a} = -\frac{3}{2} r_s \frac{|\vec{p} \times \vec{v}|^2}{|\vec{p}|^5} \vec{p}$, capturing rays inside the Event Horizon ($r \le r_s$) and bending escaping rays around the Photon Sphere ($1.5 \, r_s$).
2. **Accretion Disk & Doppler Beaming:** Exact equatorial plane-crossing interpolation eliminates banding, while Keplerian differential rotation, seamless 3D FBM plasma noise, and relativistic Doppler shifting brighten approaching plasma and redden receding plasma.
3. **4-Pass HDR Bloom Pipeline:** Renders linear HDR radiance to `RGBA16F` framebuffers, extracts bright luminance, applies separable 9-tap Gaussian blur passes, and composites with ACES Filmic tone mapping.
4. **Cinematic Camera Presets & PNG Snapshot:** Smooth orbital transitions (*Interstellar*, *Horizon Edge*, *Polar View*), live mass/Doppler sliders, and direct framebuffer PNG capture.

## Project Structure

```text
gargantua-glsl/
├── index.html
├── README.md
├── css/
│   └── styles.css
└── js/
    ├── blackholeShader.js
    └── app.js