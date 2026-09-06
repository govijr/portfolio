"use client";

import Orb from "./Orb";
import styles from "./OrbGallery.module.css";

export type DemoOrb = {
  src: string;
  alt: string;
  size: number;
  colors?: string[];
  gradient?: string;
  x: number; // % left
  y: number; // % top
  dur?: number;
  delay?: number;
  intensity?: number;
};

// Orb artwork: vivid picks from imageory.in (public Supabase bucket).
// To swap images, replace URLs here. The gallery, hero bouquet, and footer
// pile all cycle through this list, so no other code changes are needed.
// Remote URLs load via the /api/orb-image proxy (see its allow-list).
const IMAGEORY =
  "https://lyfsmqyastqqkhvmjpcb.supabase.co/storage/v1/object/public/gallery-images";
export const ORB_ART_IMAGES = [
  `${IMAGEORY}/Gradients/Chromatic-Void-Nebula.png`,
  `${IMAGEORY}/Gradients/Luminous-Blue-to-Orange-Nebula-Ribbon.png`,
  `${IMAGEORY}/Gradients/Luminous-Green-Wave-Folds.png`,
  `${IMAGEORY}/Gradients/Soft-Magenta-Nebula-Glow.png`,
  `${IMAGEORY}/Gradients/Teal-and-Crimson-Nebulae.png`,
  `${IMAGEORY}/Gradients/Teal-and-Violet-Aurora-Ribbons.png`,
  `${IMAGEORY}/Gradients/Abstract-Golden-Light-Column.png`,
  `${IMAGEORY}/Gradients/Luminous-Planetary-Arc-in-Darkness.png`,
  `${IMAGEORY}/Ethernal-flow/E1.png`,
  `${IMAGEORY}/Ethernal-flow/E3.png`,
  `${IMAGEORY}/Ethernal-flow/E5.png`,
  `${IMAGEORY}/Ethernal-flow/E7.png`,
  `${IMAGEORY}/Ethernal-flow/E9.png`,
  `${IMAGEORY}/Ethernal-flow/E10.png`,
  `${IMAGEORY}/Blue-cosmos/B2.jpg`,
  `${IMAGEORY}/Blue-cosmos/B4.png`,
  `${IMAGEORY}/Blue-cosmos/B7.png`,
  `${IMAGEORY}/Blue-cosmos/B8.png`,
  `${IMAGEORY}/Dark/Neon-Contrail-Through-the-Void.png`,
  `${IMAGEORY}/Dark/Neon-Spaceplane-Ascending-Through-Light.png`,
  `${IMAGEORY}/Dark/Ascendant-Starfighter-in-Blue-Halo.png`,
  `${IMAGEORY}/Dark/Jet-Above-a-Luminous-Energy-Arc.png`,
  `${IMAGEORY}/Flowers/Dreamy-Pastel-Tulip-Duo.png`,
  `${IMAGEORY}/Flowers/Dreamy-Pink-and-White-Floral-Macro.png`,
  `${IMAGEORY}/Flowers/Dreamy-Backlit-Lily-of-the-Valley-Blooms.png`,
  `${IMAGEORY}/celestial-bloom/c1.png`,
  `${IMAGEORY}/celestial-bloom/c5.png`,
  `${IMAGEORY}/Abstract-landscape/A1.png`,
  `${IMAGEORY}/Abstract-landscape/A3.png`,
  `${IMAGEORY}/Surreal/1.png`,
  `${IMAGEORY}/Surreal/2.png`,
  `${IMAGEORY}/Whimsical/p72.png`,
];

export function orbArtImage(index: number) {
  return ORB_ART_IMAGES[
    ((index % ORB_ART_IMAGES.length) + ORB_ART_IMAGES.length) %
      ORB_ART_IMAGES.length
  ];
}

// curated set mimicking the screenshot - mix of sizes + gradients
const RAW_ORBS: DemoOrb[] = [
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-weekly__theme-inner-glow-DGouREFh.webp",
    src: "/orb-art/image.avif",
    alt: "Crystal geode",
    size: 148,
    colors: ["#ffd6a8", "#ff8a5b", "#ff4d6a"],
    x: 42,
    y: 18,
    dur: 6.2,
    delay: 0.1,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-weekly__theme-inflated-metal-DM7A4yuQ.webp",
    src: "/orb-art/image.avif",
    alt: "Iridescent cube",
    size: 118,
    colors: ["#0a0a0a", "#1e293b", "#334155"],
    gradient: "radial-gradient(120% 120% at 30% 18%, #2a2a2a, #0a0a0a 62%, #000 100%)",
    x: 58,
    y: 12,
    dur: 5.8,
    delay: 0.4,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-weekly__theme-impressionism-DoDPfaf6.webp",
    src: "/orb-art/image.avif",
    alt: "Rainbow spoon",
    size: 132,
    colors: ["#0a0a0a", "#0a0a0a"],
    gradient: "radial-gradient(120% 120% at 28% 18%, #1a1a1a, #050505 65%, #000 100%)",
    x: 50,
    y: 38,
    dur: 6.8,
    delay: 0.8,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-recipe__theme-velvet-sculpture-CN51PDC6.webp",
    src: "/orb-art/image.avif",
    alt: "Sunset palm",
    size: 164,
    colors: ["#ff9a3c", "#ff5e62", "#ff9966"],
    x: 66,
    y: 32,
    dur: 7.1,
    delay: 0.2,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-recipe__theme-inner-glow-CDia_AlT.webp",
    src: "/orb-art/image.avif",
    alt: "Heart cloud",
    size: 142,
    colors: ["#c084fc", "#818cf8", "#22d3ee"],
    x: 32,
    y: 36,
    dur: 5.6,
    delay: 0.6,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-recipe__theme-dreamy-grain-C6Zbozbt.webp",
    src: "/orb-art/image.avif",
    alt: "Geometric torus",
    size: 96,
    colors: ["#0a0a0a", "#1a1a1a"],
    gradient: "radial-gradient(120% 120% at 28% 18%, #1c1c1c, #030303 70%, #000 100%)",
    x: 14,
    y: 42,
    dur: 6,
    delay: 1.1,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-recipe__theme-alvp9x-kfz9j_G1.webp",
    src: "/orb-art/image.avif",
    alt: "Golden tree",
    size: 132,
    colors: ["#fef3c7", "#f59e0b", "#92400e"],
    x: 74,
    y: 36,
    dur: 5.9,
    delay: 0.3,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-pet__theme-inner-glow-BanahvyC.webp",
    src: "/orb-art/image.avif",
    alt: "Chrome shell",
    size: 118,
    colors: ["#fef9c3", "#f97316", "#7c3aed"],
    x: 55,
    y: 62,
    dur: 6.4,
    delay: 0.9,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-pet__theme-impressionism-FnM8R1yw.webp",
    src: "/orb-art/image.avif",
    alt: "Fist",
    size: 136,
    colors: ["#fed7aa", "#fb923c", "#9a3412"],
    x: 88,
    y: 20,
    dur: 6.1,
    delay: 0.5,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-pet__theme-alvp9x-Dx0pVEjz.webp",
    src: "/orb-art/image.avif",
    alt: "Crystal bottle",
    size: 112,
    colors: ["#0a0a0a", "#1e1e1e"],
    gradient: "radial-gradient(120% 120% at 28% 18%, #2a2a2a, #0a0a0a 60%, #000 100%)",
    x: 44,
    y: 8,
    dur: 5.4,
    delay: 0.7,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-mood__theme-y2k-transparent-DdKYT0FL.webp",
    src: "/orb-art/image.avif",
    alt: "Holographic wave",
    size: 128,
    colors: ["#f8b4b4", "#c4b5fd", "#67e8f9"],
    x: 66,
    y: 58,
    dur: 5.7,
    delay: 1.3,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-mood__theme-impressionism-ey8blkMg.webp",
    src: "/orb-art/image.avif",
    alt: "Toy bunny",
    size: 104,
    colors: ["#e9d5ff", "#f472b6", "#fb923c"],
    x: 54,
    y: 72,
    dur: 6.6,
    delay: 0.15,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-habits__theme-inner-glow-O94q4YiW.webp",
    src: "/orb-art/image.avif",
    alt: "Portal",
    size: 92,
    colors: ["#000", "#0f172a"],
    gradient: "radial-gradient(120% 120% at 30% 18%, #1a2332, #000 70%)",
    x: 82,
    y: 52,
    dur: 5.2,
    delay: 1,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-habits__theme-impressionism-dU4Qpmp3.webp",
    src: "/orb-art/image.avif",
    alt: "Hourglass",
    size: 78,
    colors: ["#ffedd5", "#fb923c", "#7c2d12"],
    x: 30,
    y: 58,
    dur: 5,
    delay: 0.9,
  },
  // tiny specks like in screenshot
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-gifts__theme-impressionism-CkWegL48.webp",
    src: "/orb-art/image.avif",
    alt: "Speck",
    size: 42,
    colors: ["#fef3c7", "#f59e0b"],
    x: 20,
    y: 52,
    intensity: 0.85,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-briefing__theme-velvet-sculpture-Wrawob1i.webp",
    src: "/orb-art/image.avif",
    alt: "Speck 2",
    size: 48,
    colors: ["#a5f3fc", "#06b6d4"],
    x: 62,
    y: 50,
    intensity: 0.9,
  },
  {
    // src: "https://wabi.ai/_renderer/assets/app-wiki-briefing__theme-4us5p7-D-qUDOeJ.webp",
    src: "/orb-art/image.avif",
    alt: "Speck 3",
    size: 34,
    colors: ["#ddd6fe", "#8b5cf6"],
    x: 42,
    y: 60,
    intensity: 0.85,
  },
];

// Cycle every gallery orb through public/orb-art/1.jpeg, 2.jpeg, …
export const ORBS: DemoOrb[] = RAW_ORBS.map((orb, index) => ({
  ...orb,
  src: orbArtImage(index),
}));

export default function OrbGallery() {
  return (
    <section className={styles.wrap} aria-label="Liquid glass orbs">
      <div className={styles.header}>
        <h2>Liquid glass orbs</h2>
        <p>
          A collection of soft, refractive lens studies with chromatic rims, bright
          highlights, and a small tilt response. Hover to tilt.
        </p>
      </div>

      {/* Floating layout of soft glass studies. */}
      <div className={styles.canvas} aria-hidden="false">
        {ORBS.map((o, i) => (
          <div
            key={i}
            className={styles.orbItem}
            style={
              {
                left: `${o.x}%`,
                top: `${o.y}%`,
                "--dur": `${o.dur ?? 6}s`,
                "--delay": `${o.delay ?? 0}s`,
              } as React.CSSProperties
            }
          >
            <Orb
              src={o.src}
              alt={o.alt}
              size={o.size}
              colors={o.colors}
              gradient={o.gradient}
              intensity={o.intensity ?? 0.52}
            />
          </div>
        ))}

        <div className={styles.addOrb} aria-hidden="true">
          {/* A small white lens acts as the gallery's add affordance. */}
          <Orb
            src="https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=600&auto=format&fit=crop&q=60"
            alt="Add"
            size={96}
            colors={["#ffffff", "#e9e9ff", "#ffffff"]}
            intensity={0.88}
            withLiquid
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "grid",
              placeItems: "center",
              fontSize: 32,
              fontWeight: 320,
              color: "#0a0a0a",
              pointerEvents: "none",
            }}
          >
            +
          </div>
        </div>
      </div>

      {/* mobile fallback: simple centered grid */}
      <div className={styles.gridFallback}>
        {ORBS.slice(0, 8).map((o, i) => (
          <Orb
            key={i}
            src={o.src}
            alt={o.alt}
            size={Math.min(o.size, 132)}
            colors={o.colors}
            gradient={o.gradient}
          />
        ))}
      </div>
    </section>
  );
}
