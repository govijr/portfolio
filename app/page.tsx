import PortfolioExperience from "./components/PortfolioExperience";
import OrbAccumulationFooter from "./components/OrbAccumulationFooter";

const highlightBase =
  "inline rounded-[0.34em] px-[0.22em] pt-[0.04em] pb-[0.10em] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]";

const chapter =
  "inline-block -rotate-[1.5deg] translate-y-[-0.05em] rounded-full bg-[#f1e5ff] px-[0.46em] pt-[0.10em] pb-[0.17em] font-grug text-[0.76em] leading-none font-medium tracking-[-0.055em] text-[rgba(22,25,30,0.78)]";

const meme =
  "inline-block rotate-[1.2deg] -translate-y-[0.06em] rounded-full border border-[rgba(22,25,30,0.08)] bg-[#ffe0d8] px-[0.42em] pt-[0.08em] pb-[0.16em] font-grug text-[0.78em] leading-none tracking-[-0.055em] whitespace-nowrap text-[rgba(22,25,30,0.78)]";

const linkBase =
  "inline-block rounded-[0.30em] px-[0.24em] pt-[0.04em] pb-[0.10em] text-[#17191d] no-underline transition-[transform,filter] duration-[160ms] ease-out hover:-translate-y-[0.08em] hover:-rotate-1 hover:saturate-[1.08] hover:brightness-[0.98] focus-visible:outline-2 focus-visible:outline-solid focus-visible:[outline-color:rgba(22,25,30,0.55)] focus-visible:outline-offset-[3px] [font-weight:650]";

export default function Home() {
  return (
    <PortfolioExperience>
      <main className="min-h-0 overflow-hidden px-5 max-[620px]:px-4">
        <article className="mx-auto w-[min(100%,860px)] pb-[clamp(112px,16vw,220px)]
        text-4xl text-center apple tracking-tight font-bold">
          Govi, building a <br/> lot of things :)
        </article>
        <button className="bg-black text-white rounded-2xl w-1/2 mx-auto flex items-center justify-center h-12">Get in touch</button>
        {/* <OrbAccumulationFooter /> */}
      </main>
    </PortfolioExperience>
  );
}
