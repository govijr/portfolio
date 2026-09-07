import { Suspense } from "react";
import Image from "next/image";
import { getGitHubStreak, GITHUB_USERNAME } from "../lib/github-streak";
import ContributionGraph from "./components/ContributionGraph";
import OrbAccumulationFooter from "./components/OrbAccumulationFooter";
import PortfolioExperience from "./components/PortfolioExperience";

type Tick = {
  opacity: number;
  rotate: number;
};

// Opacities / tilts taken from the reference to keep the same
// organic rhythm without pasting its generated DOM verbatim.
const ACTIVE_TICKS: Tick[] = [
  { opacity: 0.488, rotate: 0 },
  { opacity: 0.68, rotate: 5 },
  { opacity: 0.648, rotate: 0 },
  { opacity: 0.632, rotate: -5 },
  { opacity: 0.488, rotate: 0 },
  { opacity: 0.656, rotate: 5 },
  { opacity: 0.672, rotate: 0 },
  { opacity: 0.56, rotate: 0 },
  { opacity: 0.416, rotate: -5 },
  { opacity: 0.688, rotate: 0 },
  { opacity: 0.584, rotate: 0 },
  { opacity: 0.56, rotate: 5 },
  { opacity: 0.312, rotate: 0 },
  { opacity: 0.632, rotate: 0 },
  { opacity: 0.488, rotate: -5 },
  { opacity: 0.472, rotate: 0 },
  { opacity: 0.728, rotate: 0 },
  { opacity: 0.608, rotate: 0 },
  { opacity: 0.712, rotate: 5 },
  { opacity: 0.68, rotate: 0 },
  { opacity: 0.544, rotate: 0 },
  { opacity: 0.704, rotate: -5 },
  { opacity: 0.736, rotate: 0 },
  { opacity: 0.672, rotate: 0 },
  { opacity: 0.784, rotate: 0 },
  { opacity: 0.8, rotate: 5 },
  { opacity: 0.808, rotate: 0 },
  { opacity: 1, rotate: 0 },
  { opacity: 0.88, rotate: -5 },
  { opacity: 0.92, rotate: 0 },
  { opacity: 0.824, rotate: 0 },
  { opacity: 0.856, rotate: 0 },
  { opacity: 0.928, rotate: 5 },
  { opacity: 0.848, rotate: 0 },
  { opacity: 0.792, rotate: 0 },
  { opacity: 0.856, rotate: -5 },
];

const MUTED_TICK_COUNT = 16;

const CATEGORY_DOT: Record<string, string> = {
  personal: "bg-[#17191d]",
  repository: "bg-[#5b6cff]",
  gallery: "bg-[#ff8a5c]",
};

type IndexItem = {
  title: string;
  description?: string;
  href?: string;
  category: string;
  disabled?: boolean;
};

const COOKING: IndexItem[] = [
  {
    title: "a very cool stealth project",
    description: "locked. launching later.",
    category: "personal",
    disabled: true,
  },
  {
    title: "another very cool stealth project",
    description: "also locked. also later.",
    category: "personal",
    disabled: true,
  },
  {
    title: "yet another suspiciously cool stealth project",
    description: "you get the idea.",
    category: "personal",
    disabled: true,
  },
  {
    title: "something else",
    description: "stealth, still.",
    category: "personal",
    disabled: true,
  },
  {
    title: "more soon™",
    description: "launching them one by one.",
    category: "gallery",
    disabled: true,
  },
];

const SOCIALS = [
  { label: "email", href: "mailto:govvijr@gmail.com" },
  { label: "x", href: "https://x.com/kirtandopamine" },
  { label: "github", href: `https://github.com/${GITHUB_USERNAME}` },
];

function DecorativeTicks() {
  return (
    <div className="flex items-center justify-between" aria-hidden="true">
      {ACTIVE_TICKS.map((tick, index) => (
        <span
          key={`active-${index}`}
          className="block h-9 w-[2px] rounded-full bg-[#17191d] lg:w-[3px]"
          style={{
            opacity: tick.opacity,
            rotate: `${tick.rotate}deg`,
          }}
        />
      ))}
      {Array.from({ length: MUTED_TICK_COUNT }).map((_, index) => (
        <span
          key={`muted-${index}`}
          className="block h-9 w-[2px] rounded-full bg-[rgba(23,25,29,0.12)] lg:w-[3px]"
        />
      ))}
    </div>
  );
}

function CategoryDot({ category }: { category: string }) {
  return (
    <span
      aria-hidden="true"
      data-category={category}
      className={`inline-block size-[7px] shrink-0 rounded-[2px] ${
        CATEGORY_DOT[category] ?? "bg-[#17191d]"
      }`}
    />
  );
}

function IndexRow({ item }: { item: IndexItem }) {
  const inner = (
    <>
      <p className="relative text-[#17191d]">
        {item.title}
        <span
          aria-hidden="true"
          className="absolute top-1/2 -left-2 hidden -translate-x-full -translate-y-1/2 group-hover/list-item:block group-focus-visible/list-item:block"
        >
          <CategoryDot category={item.category} />
        </span>
      </p>
      {item.description ? (
        <p className="text-[rgba(23,25,29,0.62)]">{item.description}</p>
      ) : null}
    </>
  );

  if (item.disabled || !item.href) {
    return (
      <div
        className="group/list-item flex cursor-not-allowed flex-col rounded-md opacity-40 md:opacity-40"
        aria-disabled="true"
      >
        {inner}
      </div>
    );
  }

  return (
    <a
      href={item.href}
      className="group/list-item flex flex-col rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[rgba(23,25,29,0.4)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#fdfdfc]"
    >
      {inner}
    </a>
  );
}

// Streams in separately so the GitHub API round-trip never blocks first
// paint: the fallback is the same DecorativeTicks shown when there is no
// streak, then it swaps to the live graph once the data arrives.
async function StreakGraph() {
  const streak = await getGitHubStreak();
  if (!streak) return <DecorativeTicks />;
  return <ContributionGraph streak={streak} />;
}

export default function Home() {
  return (
    <PortfolioExperience>
      <main className="min-h-0 overflow-y-auto">
        <div className="mx-auto flex min-h-screen w-full max-w-xl grow flex-col px-4 py-20">
          <div className="relative flex flex-col gap-4">
            {/* <span
              aria-label="occasionally available for freelance"
              title="occasionally available"
              className="absolute top-1 right-0 size-[11px] rounded-[3px] bg-[#17191d]"
            /> */}
            <Image
              src="/me.png"
              alt="Govi"
              width={80}
              height={80}
              priority
              className="absolute -top-2 right-0 size-10 rounded-[3px]"
            />
            <h2 className="pr-6 text-[28px] leading-[1.15] font-semibold tracking-[-0.02em] text-[#17191d]">
              hi, i&apos;m govi.
            </h2>
            <p className="text-[17px] leading-relaxed text-[rgba(23,25,29,0.62)]">
              i build things on computers.
            </p>
            <p className="text-[17px] leading-relaxed text-[rgba(23,25,29,0.62)]">
              i&apos;m a full-stack dev. like, unfortunately,{" "}
              <em>actually</em> full-stack.
            </p>
            <p className="text-[17px] leading-relaxed text-[rgba(23,25,29,0.62)]">
              i&apos;ve built low-level stuff in rust &amp; c++, ml stuff in
              python, web apps in react/typescript, mobile apps in react native
              &amp; swiftui, macos apps in swift... and a bunch of other things
              i&apos;ve probably forgotten.
            </p>
            <p className="text-[17px] leading-relaxed text-[rgba(23,25,29,0.62)]">
              technically i&apos;m an ML graduate too. from a very average
              university :)
            </p>
          </div>

          <div className="flex flex-col gap-3 py-10">
            <Suspense fallback={<DecorativeTicks />}>
              <StreakGraph />
            </Suspense>
          </div>

          <div className="flex flex-col gap-10 lg:gap-12">
            <div className="flex flex-col gap-4">
              <p className="text-[#17191d] underline">some lore</p>
              <div className="flex flex-col gap-3 text-[17px] leading-relaxed text-[rgba(23,25,29,0.62)]">
                <p>
                  i graduated, got my first swe job at payy.link, and then got
                  laid off 9 months later.
                </p>
                <p>
                  naturally, i spent my severance travelling around asia because
                  why not?
                </p>
                <p>somehow i never really stopped travelling.</p>
                <p>but i&apos;m back to building. a lot.</p>
                <p>
                  these days i&apos;d rather bet on myself, so i&apos;m working
                  on a bunch of things of my own.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <p className="text-[#17191d] underline">currently cooking</p>
              <ul className="flex list-none flex-col gap-4 p-0">
                {COOKING.map((item) => (
                  <li key={item.title}>
                    <IndexRow item={item} />
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col gap-4">
              <p className="text-[#17191d] underline">things that escaped stealth</p>
              <p className="px-4 flex flex-col text-[17px] leading-relaxed text-[rgba(23,25,29,0.62)]">
                <a href="https://macbg.cool"><span><CategoryDot category="gallery"/> &nbsp;&nbsp; macbg.cool</span></a>
                <a href="https://detach.run"><span><CategoryDot category="gallery"/> &nbsp;&nbsp; detach.run</span></a>
                <a href="https://payy.link"><span><CategoryDot category="gallery"/> &nbsp;&nbsp; payy.link</span></a>
                <a href="https://github.com/govijr/react-native-rs"><span><CategoryDot category="gallery"/> &nbsp;&nbsp; react-native-rs</span></a>
                <a href="https://github.com/govijr/DynamicNotch-MacOS"><span><CategoryDot category="gallery"/> &nbsp;&nbsp; dynamic notch lib</span></a>
                <a href="https://github.com/govijr/Computeflow-ASLB"><span><CategoryDot category="gallery"/> &nbsp;&nbsp; computeflow aslb</span></a>
                <a href="https://github.com/govijr/Ignite"><span><CategoryDot category="gallery"/> &nbsp;&nbsp; ignite</span></a>
                <a href="https://github.com/govijr/Simple-Neural-Networks"><span><CategoryDot category="gallery"/> &nbsp;&nbsp; snn</span></a>
                <a href="https://github.com/govijr/"><span><CategoryDot category="gallery"/> &nbsp;&nbsp; a bunch or more ...</span></a>
              </p>
            </div>

            <div className="flex flex-col gap-4">
              <p className="text-[#17191d] underline">i&apos;ve built with</p>
              <p className="text-[17px] leading-relaxed text-[rgba(23,25,29,0.62)]">
                rust · c++ · python · pytorch · react · typescript · react
                native · swift · swiftui · postgres · and whatever else the
                project needed
              </p>
              <p className="text-[17px] leading-relaxed text-[rgba(23,25,29,0.62)]">
                i don&apos;t particularly care what the stack is. i just like
                figuring out how things work and shipping them.
              </p>
            </div>

            <div className="flex flex-col gap-4">
              <p className="text-[#17191d] underline">pay me to build something</p>
              <p className="text-[17px] leading-relaxed text-[rgba(23,25,29,0.62)]">
                despite everything above, i&apos;m occasionally available for
                freelance work.
              </p>
              <p className="text-[17px] leading-relaxed text-[rgba(23,25,29,0.62)]">
                if you have something interesting to build, say hi :)
              </p>
            </div>
          </div>

          <div className="mt-auto flex flex-row gap-4 pt-12 text-[rgba(23,25,29,0.62)]">
            {SOCIALS.map((social) => (
              <a
                key={social.label}
                target="_blank"
                rel="noreferrer"
                href={social.href}
                className="rounded-sm outline-none hover:text-[#17191d] hover:underline focus-visible:ring-2 focus-visible:ring-[rgba(23,25,29,0.4)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#fdfdfc]"
              >
                {social.label}
              </a>
            ))}
          </div>
        </div>
        <div className="mx-auto w-full max-w-full">
          <OrbAccumulationFooter />
        </div>
      </main>
    </PortfolioExperience>
  );
}
