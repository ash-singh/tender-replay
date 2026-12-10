import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { Mark, SITE } from "@/lib/site/brand";

export const alt = `${SITE.name}: ${SITE.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The picture shown when a Bid Expert link is shared (LinkedIn, Slack, X, mail apps). */
export default async function OpengraphImage() {
  const hero = await readFile(path.join(process.cwd(), "public/visuals/hero-stack.jpg"));
  const heroSrc = `data:image/jpeg;base64,${hero.toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: SITE.light, borderTop: `16px solid ${SITE.navy}` }}>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 0 64px 72px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <Mark size={72} />
          <div style={{ fontSize: 44, fontWeight: 700, color: SITE.navyDark }}>{SITE.name}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.1, color: SITE.navyDark, letterSpacing: -1.5 }}>{SITE.tagline}</div>
          <div style={{ fontSize: 34, lineHeight: 1.35, color: "#475569", maxWidth: 640 }}>
            Winning starts with not losing on a technicality.
          </div>
        </div>
        <div style={{ fontSize: 26, color: SITE.navy, fontWeight: 600 }}>Bid checks for EU public tenders</div>
      </div>
      <img src={heroSrc} width={480} height={394} alt="" style={{ alignSelf: "center", marginRight: 40 }} />
      </div>
    ),
    size,
  );
}
