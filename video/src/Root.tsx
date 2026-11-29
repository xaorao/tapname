import { Audio, Composition, Sequence, staticFile } from "remotion";
import { BREAK, Break, CHAPTER, CHAPTERS, CLOSE, Chapter, Close, HOOK, HOW, Hook, How, MAGIC, Magic, PROOF, Proof, VISION, Vision } from "./scenes";
import { C } from "./ui";

const parts: [number, React.ReactNode, string][] = [
  [HOOK, <Hook key="hook" />, "hook"],
  [MAGIC, <Magic key="magic" />, "magic"],
  [PROOF, <Proof key="proof" />, "proof"],
  ...CHAPTERS.map((_, i): [number, React.ReactNode, string] => [CHAPTER, <Chapter key={`c${i}`} index={i} />, `c${i}`]),
  [HOW, <How key="how" />, "how"],
  [BREAK, <Break key="break" />, "break"],
  [VISION, <Vision key="vision" />, "vision"],
  [CLOSE, <Close key="close" />, "close"],
];
const total = parts.reduce((n, [d]) => n + d, 0);

function Film() {
  let from = 0;
  return (
    <div style={{ position: "absolute", inset: 0, background: C.paper }}>
      {parts.map(([d, node, voice], i) => {
        const start = from;
        from += d;
        return (
          <Sequence key={i} from={start} durationInFrames={d}>
            {node}
            <Sequence from={12}><Audio src={staticFile(`voice/${voice}.wav`)} /></Sequence>
          </Sequence>
        );
      })}
    </div>
  );
}

export function Root() {
  return <Composition id="Tapname" component={Film} durationInFrames={total} fps={30} width={1920} height={1080} />;
}
