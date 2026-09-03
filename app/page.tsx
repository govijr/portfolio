import PortfolioExperience from "./components/PortfolioExperience";
import OrbAccumulationFooter from "./components/OrbAccumulationFooter";
import styles from "./page.module.css";

export default function Home() {
  return (
    <PortfolioExperience>
      <main className={styles.content}>
        <article className={styles.story}>
          <p className={styles.storyText}>
            <span className={`${styles.highlight} ${styles.highlightYellow}`}>
              hi, i&apos;m govi.
            </span>{" "}
            i build things on computers. <span className={styles.meme}>hello, world 👋</span>{" "}
            i&apos;m a <strong>full-stack dev</strong>. like, unfortunately, <em>actually</em>{" "}
            full-stack. <span className={styles.meme}>no, really 🫠</span>{" "}
            i&apos;ve built low-level stuff in rust &amp; c++, ml stuff in python, web apps in
            react/typescript, mobile apps in react native &amp; swiftui, macos apps in swift...
            and a bunch of other things i&apos;ve probably forgotten.
            <br />
            <br />
            technically i&apos;m an <span className={styles.highlightBlue}>ML graduate</span> too.
            from a very average university :)
            <br />
            <br />
            <span className={styles.chapter}>some lore</span>
            <br />
            i graduated, got my first swe job at payy.link, and then got laid off 9 months later.
            naturally, i spent my severance travelling around asia because why not? <span className={styles.meme}>plot twist 🌏</span>{" "}
            somehow i never really stopped travelling. but i&apos;m back to building. a lot.
            these days i&apos;d rather <strong>bet on myself</strong>, so i&apos;m working on a bunch of
            things of my own.
            <br />
            <br />
            <span className={styles.chapter}>currently cooking</span>
            <br />
            <span className={styles.lockLine}><span aria-hidden="true">🔒</span> a very cool stealth project</span>
            <br />
            <span className={styles.lockLine}><span aria-hidden="true">🔒</span> another very cool stealth project</span>
            <br />
            <span className={styles.lockLine}><span aria-hidden="true">🔒</span> yet another suspiciously cool stealth project</span>
            <br />
            <span className={styles.lockLine}><span aria-hidden="true">🔒</span> something else</span>
            <br />
            <span className={styles.lockLine}><span aria-hidden="true">🔒</span> more soon™</span>
            <br />
            i&apos;m building quite a few things in stealth right now and i&apos;ll launch them one by one.
            <br />
            <br />
            <span className={styles.chapter}>things that escaped stealth</span>
            <br />
            <span className={styles.projectName}>project one</span> small description of the weird thing you built.{" "}
            <a className={`${styles.link} ${styles.linkPink}`} href="https://example.com">website</a>{" "}
            <a className={`${styles.link} ${styles.linkGreen}`} href="https://github.com/your-handle">github</a>
            <br />
            <span className={styles.projectName}>project two</span> small description of another weird thing you built.{" "}
            <a className={`${styles.link} ${styles.linkOrange}`} href="https://example.com">website</a>{" "}
            <a className={`${styles.link} ${styles.linkLavender}`} href="https://github.com/your-handle">github</a>
            <br />
            <span className={styles.projectName}>project three</span> you get the idea.{" "}
            <a className={`${styles.link} ${styles.linkBlue}`} href="https://example.com">website</a>{" "}
            <a className={`${styles.link} ${styles.linkYellow}`} href="https://github.com/your-handle">github</a>
            <br />
            <br />
            <span className={styles.chapter}>i&apos;ve built with</span>
            <br />
            <span className={styles.stack}>rust · c++ · python · pytorch · react · typescript · react native · swift · swiftui · postgres · and whatever else the project needed</span>
            <br />
            i don&apos;t particularly care what the stack is. i just like figuring out how things work and shipping them.{" "}
            <span className={styles.meme}>ship it 🚢</span>
            <br />
            <br />
            <span className={styles.chapter}>pay me to build something</span>
            <br />
            despite everything above, i&apos;m occasionally available for freelance work. if you have
            something interesting to build, <span className={`${styles.highlight} ${styles.highlightMint}`}>say hi :)</span>
            <br />
            <br />
            <a className={`${styles.link} ${styles.linkYellow}`} href="mailto:hello@example.com">email</a>{" "}
            ·{" "}
            <a className={`${styles.link} ${styles.linkMint}`} href="https://x.com/your-handle">x</a>{" "}
            ·{" "}
            <a className={`${styles.link} ${styles.linkLavender}`} href="https://github.com/your-handle">github</a>
          </p>
        </article>
        <OrbAccumulationFooter />
      </main>
    </PortfolioExperience>
  );
}
