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
  description: string;
  href?: string;
  category: string;
  disabled?: boolean;
};

const FEATURED: IndexItem[] = [
  {
    title: "The Repository",
    description: "Resources and essays about developing delightful web apps",
    href: "/repository",
    category: "repository",
  },
  {
    title: "Regular Gallery",
    description: "A collection of art that I've created or collected",
    category: "gallery",
    disabled: true,
  },
];

const WRITING: IndexItem[] = [
  {
    title: "Design Engineering",
    description:
      "What design engineering is, how it's changed, and where it's going",
    href: "/s/design-engineering",
    category: "personal",
  },
  {
    title: "Agent-Native Coding Environments",
    description:
      "Building coding environments that are designed for agentic programming",
    href: "/repository/agent-native-coding-environments",
    category: "repository",
  },
  {
    title: "A System of Simple Heuristics & Philosophies",
    description:
      "How I think about time, opportunities, relationships, life and more",
    href: "/s/heuristics",
    category: "personal",
  },
  {
    title: "Song of the Day",
    description:
      "Music I listen to day-to-day, selected by myself or algorithmically",
    href: "/song-of-the-day",
    category: "personal",
  },
];

const SOCIALS = [
  { label: "Email", href: "mailto:hello@example.com" },
  { label: "LinkedIn", href: "https://www.linkedin.com/" },
  { label: "X", href: "https://x.com/" },
  { label: "Github", href: "https://github.com/" },
];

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
      <p className="text-[rgba(23,25,29,0.62)]">{item.description}</p>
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

export default function Home() {
  return (
    <PortfolioExperience>
      <main className="min-h-0 overflow-hidden px-5 max-[620px]:px-4">
        <div className="mx-auto flex min-h-screen w-full max-w-xl grow flex-col px-4 py-20">
          <div className="relative flex flex-col gap-4">
            <span
              aria-label="Available"
              title="Available"
              className="absolute top-1 right-0 size-[11px] rounded-[3px] bg-[#17191d]"
            />
            <h2 className="pr-6 text-[28px] leading-[1.15] font-semibold tracking-[-0.02em] text-[#17191d]">
              Govi
            </h2>
            <p className="text-[17px] leading-relaxed text-[rgba(23,25,29,0.62)]">
              Full-stack, unfortunately. I build things on computers and
              occasionally ship them.
            </p>
          </div>

          <div className="py-10 lg:py-12" aria-hidden="true">
            <div className="flex items-center justify-between">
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
          </div>

          <div className="flex flex-col gap-10 lg:gap-12">
            <ul className="grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-2">
              {FEATURED.map((item) => (
                <li key={item.title}>
                  <IndexRow item={item} />
                </li>
              ))}
            </ul>

            <div className="flex flex-col gap-4">
              <p className="text-[#17191d]">Writing</p>
              <ul className="flex list-none flex-col gap-4 p-0">
                {WRITING.map((item) => (
                  <li key={item.title}>
                    <IndexRow item={item} />
                  </li>
                ))}
              </ul>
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
      </main>
    </PortfolioExperience>
  );
}
