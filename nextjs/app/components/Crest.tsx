import { logoFor } from "@/lib/data";

// Crest renders the team-name monogram fallback. logoFor (lib/data.ts) looks
// the team up in the 121-team map; every team has logo: undefined (no
// confirmed logo source — API-Sports media.api-sports.io is NOT inherited),
// so the <img> branch below is currently unreachable and the monogram is
// what renders. The branch stays so a future confirmed local logo needs only
// a map change, never a component change.
const SIZES = { sm: 20, md: 26, xl: 56 } as const;

function blueHue(slug: string): number {
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
  return 205 + (h % 24);
}

export function Crest({ club, slug, size }: { club: string; slug: string; size?: "sm" | "xl" }) {
  const px = SIZES[size ?? "md"];
  const logo = logoFor(slug);
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logo} width={px} height={px} alt="" aria-hidden loading="lazy"
      style={{ objectFit: "contain", flex: "none", display: "inline-block" }} />;
  }
  const words = club.split(/\s+/).filter(Boolean);
  const initials = words.length === 1 ? words[0].slice(0, 2) : (words[0][0] + words[words.length - 1][0]).slice(0, 2);
  return (
    <span className={`crest${size ? ` ${size}` : ""}`} aria-hidden
      style={{ background: `hsl(${blueHue(slug)} 38% 34%)`, width: px, height: px, fontSize: px * 0.38 }}>
      {initials}
    </span>
  );
}
