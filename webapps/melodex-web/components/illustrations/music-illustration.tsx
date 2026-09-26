import type { CSSProperties, ReactNode } from "react";

import { illustrationCopy, type IllustrationKind } from "@/lib/illustrations";
import { cn } from "@/lib/utils";
import { IllustrationMotion } from "./illustration-motion";
import styles from "./music-illustration.module.css";

const colors = ["#58b7de", "#a395db", "#78bca9", "#e5b46e"];
const washes = ["#e4f4fc", "#efebfa", "#e7f4ee", "#fff3df"];
const parts = ["DRUMS", "BASS", "KEYS", "MELODY"];

function Panel({ x, y, w, h, children }: { x: number; y: number; w: number; h: number; children?: ReactNode }) {
  return <g transform={`translate(${x} ${y})`}>
    <rect x={0} y={7} width={w} height={h} rx={14} fill="#234d6b" opacity=".045" />
    <rect width={w} height={h} rx={14} className={styles.panel} />
    {children}
  </g>;
}

function Spark({ x, y, size = 13 }: { x: number; y: number; size?: number }) {
  return <path d={`M ${x} ${y - size} Q ${x} ${y} ${x + size} ${y} Q ${x} ${y} ${x} ${y + size} Q ${x} ${y} ${x - size} ${y} Q ${x} ${y} ${x} ${y - size}`} fill="#168dc1" />;
}

function Wire({ d }: { d: string }) {
  return <g><path d={d} className={styles.wire} /><path d={d} className={styles.flow} /></g>;
}

function Notes({ x, y, w, h, color = colors[0], seed = 0, animate = true }: { x: number; y: number; w: number; h: number; color?: string; seed?: number; animate?: boolean }) {
  return <g>{Array.from({ length: 7 }, (_, i) => <rect
    key={i} x={x + i * w / 8} y={y + ((i * 3 + seed * 2) % 5) * h / 6}
    width={w / 8 - 3} height={Math.max(3, h / 7)} rx={2} fill={color}
    className={animate ? styles.note : undefined}
  />)}</g>;
}

function Wave({ x, y, w, color = colors[0] }: { x: number; y: number; w: number; color?: string }) {
  return <g>{Array.from({ length: 29 }, (_, i) => {
    const height = 8 + Math.abs(Math.sin(i * 1.7) * Math.cos(i * .4)) * 36;
    return <rect key={i} x={x + i * w / 29} y={y - height / 2} width={Math.max(2, w / 29 - 3)} height={height} rx={2} fill={color} className={styles.meter} />;
  })}</g>;
}

function Timeline({ x, y, w = 490, h = 260, selected = false, structured = false, template = false }: {
  x: number; y: number; w?: number; h?: number; selected?: boolean; structured?: boolean; template?: boolean;
}) {
  const left = 88;
  const trackWidth = w - left - 18;
  const lane = (h - 64) / 4;
  const clipWidth = trackWidth / 3;
  return <Panel x={x} y={y} w={w} h={h}>
    <circle cx={19} cy={21} r={3} fill="#168dc1" />
    <text x={31} y={25} className={styles.small}>SESSION / 086</text>
    <text x={w - 69} y={25} className={styles.small}>D minor</text>
    <path d={`M 0 39 H ${w}`} stroke="#e1e9ef" />
    {["INTRO", "VERSE", "CHORUS"].map((name, i) => <g key={name}>
      <text x={left + i * clipWidth + 4} y={54} className={styles.small} style={{ fontSize: 9 }}>{name}</text>
      <path d={`M ${left + i * clipWidth} 62 V ${h - 10}`} stroke="#e4ecf1" strokeDasharray="3 4" />
    </g>)}
    {parts.map((part, row) => <g key={part}>
      <circle cx={18} cy={77 + row * lane} r={3} fill={colors[row]} />
      <text x={29} y={81 + row * lane} className={styles.small} style={{ fontSize: 9 }}>{part}</text>
      {[0, 1, 2].map(col => {
        if (structured && col === 0 && (row === 0 || row === 3)) return null;
        const clipX = left + col * clipWidth + 3;
        const clipY = 64 + row * lane;
        const active = selected && col === 2 && row === 2;
        return <g key={col} opacity={selected && !active ? .58 : 1}>
          <rect x={clipX} y={clipY} width={clipWidth - 7} height={lane - 8} rx={5} fill={washes[row]} stroke={template ? colors[row] : "none"} strokeDasharray={template ? "4 4" : undefined} />
          <Notes x={clipX + 7} y={clipY + 7} w={clipWidth - 18} h={lane - 19} color={colors[row]} seed={row + col} animate={!selected || active} />
          {active && <rect x={clipX - 3} y={clipY - 3} width={clipWidth - 1} height={lane - 2} rx={7} className={styles.halo} />}
        </g>;
      })}
    </g>)}
    <g className={styles.playhead} style={{ "--travel": `${trackWidth - 6}px` } as CSSProperties}>
      <path d={`M ${left + 3} 61 V ${h - 10}`} stroke="#137faa" strokeWidth={1.5} />
      <path d={`M ${left - 1} 59 h 8 l -4 6 z`} fill="#137faa" />
    </g>
  </Panel>;
}

function PromptScene({ context = false, copilot = false }: { context?: boolean; copilot?: boolean }) {
  return <>
    <Wire d="M 200 228 V 250 Q 200 264 214 264 H 370" />
    <Timeline x={370} y={151} w={374} h={266} selected={copilot || context} />
    <g className={styles.float}>
      <Panel x={52} y={98} w={296} h={130}>
        <Spark x={28} y={28} size={10} />
        <text x={49} y={33} className={styles.label}>{context ? "Continue this motif" : copilot ? "Give the chorus a lift" : "A late-night, lo-fi groove"}</text>
        <text x={23} y={63} className={styles.small}>{context ? "Use these notes as the starting point." : copilot ? "Keep the verse just as it is." : "Warm keys. Dry drums. Room to breathe."}</text>
        <rect x={22} y={83} width={context ? 143 : 116} height={27} rx={13.5} fill="#e8f5fc" />
        <text x={35} y={101} className={styles.small} fill="#167cac">{context ? "♫  selected-motif.mid" : "86 BPM · D minor"}</text>
        <circle cx={267} cy={96} r={13} fill="#168dc1" />
        <path d="m 262 97 5 -5 5 5 m -5 -5 v 10" fill="none" stroke="white" strokeWidth={1.5} />
      </Panel>
    </g>
    <path d="M 98 257 V 327 Q 98 341 112 341 H 237" className={styles.wire} strokeDasharray="4 5" />
    <circle cx={98} cy={256} r={4} fill="#a395db" />
    <text x={62} y={371} className={styles.small}>{copilot ? "Same song." : context ? "Your musical context." : "A direction, not a dead end."}</text>
    <text x={62} y={390} className={styles.label}>{copilot ? "A new possibility." : "Every part stays editable."}</text>
    <Spark x={709} y={119} size={18} />
  </>;
}

function StudioScene({ arrangement = false }: { arrangement?: boolean }) {
  return <>
    <Timeline x={84} y={92} w={632} h={arrangement ? 302 : 226} structured />
    {!arrangement && <>
      <Panel x={111} y={336} w={347} h={85}>
        <text x={17} y={24} className={styles.small}>PIANO ROLL</text>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => <rect key={i} x={17 + i * 12} y={36} width={10} height={32} rx={2} fill={i % 3 === 1 ? "#bfd0de" : "#edf2f6"} />)}
        <Notes x={143} y={36} w={183} h={32} color={colors[2]} />
      </Panel>
      <Panel x={476} y={336} w={214} h={85}>
        <text x={17} y={24} className={styles.small}>MIXER</text>
        {colors.map((color, i) => <g key={color}>
          <path d={`M ${21 + i * 48} 36 v 33`} stroke="#d8e3eb" strokeWidth={3} strokeLinecap="round" />
          <rect x={15 + i * 48} y={43 + (i % 2) * 13} width={12} height={7} rx={2} fill={color} className={styles.float} />
          <rect x={31 + i * 48} y={40} width={4} height={27} rx={2} fill={color} className={styles.meter} />
        </g>)}
      </Panel>
    </>}
    {arrangement && <text x={400} y={422} textAnchor="middle" className={styles.small}>Make an entrance. Leave some space. Let the chorus open up.</text>}
  </>;
}

function ExportScene() {
  return <>
    <Panel x={59} y={151} w={270} h={210}>
      <text x={22} y={31} className={styles.label}>YOUR SESSION</text>
      {parts.map((part, i) => <g key={part}>
        <rect x={21} y={50 + i * 35} width={228} height={28} rx={5} fill={washes[i]} />
        <Notes x={32} y={56 + i * 35} w={211} h={17} color={colors[i]} seed={i} />
      </g>)}
    </Panel>
    {[140, 260, 380].map(y => <Wire key={y} d={`M 329 256 H 389 Q 412 256 412 ${y < 256 ? 233 : y > 256 ? 279 : 256} V ${y} H 480`} />)}
    {[["WAV", "The whole feeling"], ["STEMS", "Every part, separated"], ["MIDI", "Notes you can reshape"]].map(([name, sub], i) => <g key={name} className={styles.float}>
      <Panel x={480} y={97 + i * 120} w={260} h={86}>
        <rect x={17} y={18} width={50} height={50} rx={10} fill={washes[i]} />
        {i === 0 ? <Wave x={25} y={43} w={34} /> : i === 1 ? [0, 1, 2].map(j => <path key={j} d={`M 28 ${33 + j * 10} h 28`} stroke={colors[j]} strokeWidth={4} strokeLinecap="round" />) : <Notes x={24} y={30} w={40} h={26} color={colors[2]} />}
        <text x={83} y={37} className={styles.label}>{name}</text>
        <text x={83} y={57} className={styles.small}>{sub}</text>
      </Panel>
    </g>)}
  </>;
}

function WorkspaceScene() {
  return <>
    <Panel x={61} y={111} w={430} h={260}>
      <circle cx={20} cy={19} r={3} fill="#a2bacb" /><circle cx={32} cy={19} r={3} fill="#c2d1dc" /><circle cx={44} cy={19} r={3} fill="#dce6ed" />
      <text x={72} y={23} className={styles.small}>MIDNIGHT / desktop</text>
      {colors.map((color, i) => <g key={color}><rect x={23} y={46 + i * 47} width={384} height={36} rx={5} fill={washes[i]} /><Notes x={40} y={53 + i * 47} w={354} h={23} color={color} seed={i} /></g>)}
    </Panel>
    <path d="M 239 372 v 24 m -53 0 h 106" stroke="#95afc1" strokeWidth={5} strokeLinecap="round" />
    <Wire d="M 453 171 C 538 171 505 235 551 235" />
    <g className={styles.float}><Panel x={464} y={226} w={274} h={169}>
      <rect x={14} y={12} width={246} height={23} rx={6} fill="#eef4f7" />
      <text x={29} y={28} className={styles.small}>melodex / workspace</text>
      {colors.map((color, i) => <g key={color}><rect x={18} y={47 + i * 28} width={238} height={22} rx={4} fill={washes[i]} /><Notes x={28} y={52 + i * 28} w={220} h={13} color={color} seed={i} /></g>)}
    </Panel></g>
    <text x={568} y={141} textAnchor="middle" className={styles.label}>Same project.</text>
    <text x={568} y={162} textAnchor="middle" className={styles.small}>Another place to make it.</text>
  </>;
}

function ParallelScene() {
  return <>
    <circle cx={118} cy={255} r={46} fill="white" stroke="#c7d7e2" /><Spark x={118} y={255} size={23} />
    <text x={118} y={328} textAnchor="middle" className={styles.label}>One direction</text>
    {[142, 255, 368].map((y, i) => <g key={y}>
      <Wire d={`M 166 255 C 203 255 199 ${y} 245 ${y}`} />
      <Wire d={`M 460 ${y} C 516 ${y} 487 255 548 255`} />
      <Panel x={245} y={y - 43} w={215} h={86}>
        <circle cx={19} cy={24} r={4} fill={colors[i]} /><text x={32} y={28} className={styles.label}>{["Rhythm", "Harmony", "Melody"][i]}</text>
        <Notes x={18} y={42} w={184} h={27} color={colors[i]} seed={i} />
      </Panel>
    </g>)}
    <Panel x={548} y={174} w={186} h={162}>
      <text x={18} y={29} className={styles.label}>One arrangement</text>
      {colors.slice(0, 3).map((color, i) => <g key={color}><rect x={17} y={44 + i * 34} width={152} height={27} rx={4} fill={washes[i]} /><Notes x={26} y={49 + i * 34} w={137} h={17} color={color} seed={i} /></g>)}
    </Panel>
  </>;
}

function PreferencesScene() {
  return <>
    <Wire d="M 358 254 H 431" />
    <Panel x={62} y={111} w={296} h={285}>
      <text x={25} y={35} className={styles.label}>YOUR STARTING POINT</text>
      {[["Tempo", "86 BPM"], ["Key", "D minor"], ["Density", "Room to breathe"]].map(([label, value], i) => <g key={label}>
        <text x={25} y={78 + i * 77} className={styles.small}>{label}</text>
        <text x={271} y={78 + i * 77} textAnchor="end" className={styles.label}>{value}</text>
        <path d={`M 27 ${99 + i * 77} H 269`} stroke="#e1eaf0" strokeWidth={5} strokeLinecap="round" />
        <path d={`M 27 ${99 + i * 77} H ${[157, 201, 112][i]}`} stroke={colors[i]} strokeWidth={5} strokeLinecap="round" />
        <circle cx={[157, 201, 112][i]} cy={99 + i * 77} r={8} fill="white" stroke={colors[i]} strokeWidth={3} className={styles.float} />
      </g>)}
    </Panel>
    <Panel x={431} y={148} w={303} h={213}>
      <text x={21} y={33} className={styles.label}>A familiar feeling, from bar one.</text>
      {colors.slice(0, 3).map((color, i) => <g key={color}><rect x={21} y={54 + i * 47} width={261} height={36} rx={5} fill={washes[i]} /><Notes x={33} y={64 + i * 47} w={241} h={20} color={color} seed={i} /></g>)}
    </Panel>
  </>;
}

function LibraryScene({ midi = false }: { midi?: boolean }) {
  return <>
    <Panel x={62} y={103} w={300} h={296}>
      <rect x={18} y={19} width={264} height={39} rx={9} fill="#f0f5f8" />
      <circle cx={37} cy={37} r={6} fill="none" stroke="#7292a8" strokeWidth={1.5} /><path d="m 41 42 5 5" stroke="#7292a8" strokeWidth={1.5} />
      <text x={57} y={43} className={styles.label}>{midi ? "MIDI phrases · 8 bars" : "Warm keys · 86 BPM"}</text>
      {["Dusty Rhodes", "Soft piano", "Tape keys"].map((name, i) => <g key={name} opacity={i === 0 ? 1 : .55}>
        <rect x={18} y={77 + i * 69} width={264} height={58} rx={7} fill={i === 0 ? "#e7f4fb" : "#f6f8fa"} stroke={i === 0 ? "#75bcdb" : "none"} />
        <text x={32} y={99 + i * 69} className={styles.label}>{name}</text>
        <Notes x={33} y={108 + i * 69} w={231} h={15} color={colors[i]} seed={i} />
      </g>)}
    </Panel>
    <Wire d="M 345 213 C 392 213 363 164 416 164" />
    <g className={styles.float}><Panel x={416} y={118} w={310} h={104}>
      <text x={20} y={31} className={styles.label}>{midi ? "A phrase worth keeping" : "Found your missing piece"}</text>
      <Notes x={22} y={48} w={274} h={34} color={colors[0]} />
    </Panel></g>
    <Wire d="M 570 224 V 272" />
    <Panel x={416} y={273} w={310} h={126}>
      <text x={19} y={29} className={styles.small}>IN YOUR ARRANGEMENT</text>
      <rect x={19} y={45} width={271} height={59} rx={6} fill="#e7f4fb" />
      <Notes x={31} y={59} w={247} h={30} color={colors[0]} />
      <rect x={15} y={41} width={279} height={67} rx={9} className={styles.halo} />
    </Panel>
  </>;
}

function PlanScene({ template = false }: { template?: boolean }) {
  return <>
    <Panel x={60} y={95} w={680} h={67}>
      <Spark x={89} y={33} size={12} />
      <text x={114} y={39} className={styles.label}>{template ? "A useful song shape, ready for your own ideas." : "Start intimate. Build the tension. Let the chorus bloom."}</text>
    </Panel>
    <Wire d="M 400 164 V 205" />
    {template ? <Timeline x={92} y={205} w={616} h={211} template structured /> : <>
      <path d="M 99 282 C 170 282 200 261 274 255 S 437 177 486 223 S 594 281 701 290" fill="none" stroke="#b5dced" strokeWidth={28} strokeLinecap="round" opacity=".42" />
      <path d="M 99 282 C 170 282 200 261 274 255 S 437 177 486 223 S 594 281 701 290" className={styles.flow} />
      {["Intro", "Verse", "Chorus", "Outro"].map((label, i) => <g key={label}>
        <circle cx={118 + i * 185} cy={[281, 249, 222, 289][i]} r={7} fill={colors[i]} stroke="white" strokeWidth={3} />
        <Panel x={62 + i * 185} y={322} w={121} h={78}>
          <text x={16} y={28} className={styles.label}>{label}</text>
          <text x={16} y={52} className={styles.small}>{["Find the mood", "Bring it in", "Open it up", "Let it breathe"][i]}</text>
        </Panel>
      </g>)}
    </>}
  </>;
}

function EditScene() {
  return <>
    <Timeline x={64} y={100} w={672} h={220} selected />
    <Wire d="M 621 274 V 346 H 538" />
    <Panel x={235} y={341} w={332} h={83}>
      <text x={18} y={24} className={styles.small}>CHORUS / KEYS</text>
      <Notes x={19} y={37} w={292} h={29} color={colors[2]} seed={3} />
    </Panel>
    <text x={70} y={371} className={styles.label}>Just this part.</text>
    <text x={70} y={393} className={styles.small}>The rest stays yours.</text>
  </>;
}

function ListenScene() {
  return <>
    <Panel x={82} y={108} w={636} h={282}>
      <text x={24} y={35} className={styles.label}>MAKE SPACE TO LISTEN</text>
      {["DRUMS", "BASS", "KEYS"].map((part, i) => <g key={part} opacity={i === 1 ? 1 : .38}>
        <rect x={20} y={55 + i * 69} width={596} height={56} rx={8} fill={washes[i]} />
        <text x={36} y={87 + i * 69} className={styles.label}>{part}</text>
        <Wave x={150} y={83 + i * 69} w={367} color={colors[i]} />
        <rect x={547} y={70 + i * 69} width={49} height={26} rx={13} fill={i === 1 ? "#8877c3" : "#dce5ed"} />
        <text x={571} y={87 + i * 69} textAnchor="middle" fontSize={10} fill={i === 1 ? "white" : "#5c7284"}>{i === 1 ? "SOLO" : "MUTE"}</text>
      </g>)}
    </Panel>
    <text x={400} y={422} textAnchor="middle" className={styles.small}>Isolate the part. Hear the relationship. Find the balance.</text>
  </>;
}

function CheckpointsScene() {
  return <>
    <path d="M 142 321 H 659" className={styles.wire} />
    {["First idea", "Drier drums", "A wider chorus"].map((label, i) => <g key={label}>
      <g className={styles.float}>
        <Panel x={55 + i * 242} y={130 + (i === 1 ? 22 : 0)} w={206} h={149}>
          <text x={17} y={30} className={styles.small}>VERSION 0{i + 1}</text>
          <Notes x={18} y={50} w={178} h={49} color={colors[i]} seed={i} />
          <text x={17} y={127} className={styles.label}>{label}</text>
        </Panel>
      </g>
      <path d={`M ${158 + i * 242} ${i === 1 ? 301 : 279} V 321`} className={styles.wire} />
      <circle cx={158 + i * 242} cy={321} r={8} fill={colors[i]} stroke="white" strokeWidth={3} />
    </g>)}
    <Wire d="M 640 342 V 369 Q 640 383 626 383 H 173 Q 158 383 158 369 V 351" />
    <text x={400} y={410} textAnchor="middle" className={styles.label}>A new direction never has to erase a good idea.</text>
  </>;
}

function InstrumentsScene() {
  return <>
    <Panel x={201} y={101} w={398} h={112}>
      <text x={199} y={28} textAnchor="middle" className={styles.small}>THE SAME MUSICAL PHRASE</text>
      <Notes x={26} y={47} w={355} h={43} />
    </Panel>
    {["Piano", "Rhodes", "Synth"].map((name, i) => <g key={name}>
      <Wire d={`M 400 214 V 241 H ${158 + i * 242} V 279`} />
      <Panel x={55 + i * 242} y={279} w={206} h={123}>
        <rect x={12} y={12} width={182} height={70} rx={8} fill={washes[i]} />
        {i < 2 ? <g>{Array.from({ length: 10 }, (_, j) => <g key={j}>
          <rect x={27 + j * 15} y={28} width={13} height={39} rx={2} fill="white" stroke={colors[i]} strokeWidth={.7} />
          {j % 7 !== 2 && j % 7 !== 6 && j < 9 && <rect x={36 + j * 15} y={28} width={9} height={23} rx={2} fill={colors[i]} />}
        </g>)}</g> : <Wave x={28} y={47} w={151} color={colors[2]} />}
        <text x={103} y={105} textAnchor="middle" className={styles.label}>{name}</text>
      </Panel>
    </g>)}
  </>;
}

function Scene({ kind }: { kind: IllustrationKind }) {
  switch (kind) {
    case "prompt": return <PromptScene />;
    case "copilot": return <PromptScene copilot />;
    case "context": return <PromptScene context />;
    case "studio": return <StudioScene />;
    case "arrangement": return <StudioScene arrangement />;
    case "export": return <ExportScene />;
    case "workspace": return <WorkspaceScene />;
    case "parallel": return <ParallelScene />;
    case "preferences": return <PreferencesScene />;
    case "library": return <LibraryScene />;
    case "midi": return <LibraryScene midi />;
    case "plan": return <PlanScene />;
    case "templates": return <PlanScene template />;
    case "edit": return <EditScene />;
    case "listen": return <ListenScene />;
    case "checkpoints": return <CheckpointsScene />;
    case "instruments": return <InstrumentsScene />;
  }
}

export function MusicIllustration({ kind, className }: { kind: IllustrationKind; className?: string }) {
  const [kicker, title, description] = illustrationCopy[kind];
  return <IllustrationMotion className={cn(styles.artwork, className)}>
    <svg viewBox="0 0 800 500" width={800} height={500} role="img" aria-label={description} className={styles.canvas}>
      <title>{title}</title>
      <desc>{description}</desc>
      <g aria-hidden="true">
        <circle cx={686} cy={149} r={176} fill="none" stroke="#d6e5ef" strokeWidth={1} opacity=".55" />
        <circle cx={686} cy={149} r={209} fill="none" stroke="#d6e5ef" strokeWidth={1} opacity=".35" />
        <path d="M 40 64 H 760" stroke="#cbdbe6" strokeWidth={1} />
        <text x={40} y={43} className={styles.kicker}>{kicker}</text>
        <circle cx={752} cy={39} r={4} fill="#4fa8cf" />
        <Scene kind={kind} />
        <text x={400} y={468} textAnchor="middle" className={styles.title}>{title}</text>
      </g>
    </svg>
  </IllustrationMotion>;
}
