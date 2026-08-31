# @portfolio/spectral-glass

A focused single-orb renderer extracted for this portfolio from the spectral
sampling approach demonstrated by
[Saqoosha/Spectral-Glass](https://github.com/Saqoosha/Spectral-Glass).

The upstream project is a standalone WebGPU demo, not a library. This local
workspace package keeps only the reusable ideas needed by the onboarding orb:

- wavelength-dependent Cauchy/Abbe refraction;
- CIE 1931 spectral reconstruction;
- per-wavelength Fresnel response;
- a WebGPU renderer with a WebGL2 fallback;
- a small imperative API that can follow an existing drag interaction.

The package is private and consumed directly by the portfolio app. It is based
on upstream commit `883bdad5598abe6b49f4c05e3f0968df4d4b6f3b`.

See `LICENSE` for the upstream MIT license.
