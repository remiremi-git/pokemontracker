type Member = { uid: string; name: string; [field: string]: unknown };
type Entry = { id: string; title: string; lines: string[] };
export type Battle = {
  combatants: Member[];
  noncombatants: Member[];
  historyEntries: Entry[];
  activeIndex: number;
  round: number;
  turnsTakenThisRound: number[];
  weather: {type: string; turnsRemaining: number; isPermanent: boolean};
};

const fields = ["combatants", "noncombatants", "historyEntries", "activeIndex", "round",
  "turnsTakenThisRound", "weather"] as const;
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export function battleMatches(a: Battle, b: Battle) {
  return fields.every(key => same(a[key], b[key]));
}

// Never overwrite campaign settings, trainer links or unrelated UI state.
export function reverseBattle<T extends Battle>(current: T, after: T, before: T): T {
  if (!battleMatches(current, after)) return current;
  return {...current, ...Object.fromEntries(fields.map(key => [key, before[key]]))};
}

export type Change = {group: string; field: string; current: string; restored: string};
function label(key: string) {
  return key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, c => c.toUpperCase());
}
function value(v: unknown): string {
  if (v == null || v === "") return "None";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.map(value).join(" · ") || "None";
  if (typeof v === "object") {
    return Object.entries(v).map(([k,x]) => k === "name" ? value(x) : label(k) + " " + value(x)).join(" · ") || "None";
  }
  return String(v);
}
function members(b: Battle) {
  const result = new Map<string,{mon:Member;place:string;acted:boolean}>();
  for (const [key,place] of [["combatants","Active roster"],["noncombatants","Reserves"]] as const) {
    b[key].forEach((mon,i) => result.set(mon.uid,{mon,place,acted:key === "combatants" && b.turnsTakenThisRound.includes(i)}));
  }
  return result;
}

export function previewReversal(now: Battle, prior: Battle, trainerName: (id:string)=>string = id=>id) {
  const changes: Change[] = [];
  function add(group:string,field:string,a:unknown,b:unknown) {
    if (!same(a,b)) changes.push({group,field,current:value(a),restored:value(b)});
  }
  add("Encounter","Round",now.round || "Preparation",prior.round || "Preparation");
  const active = (s:Battle) => s.combatants[s.activeIndex];
  if (active(now)?.uid !== active(prior)?.uid)
    add("Encounter","Active turn",active(now)?.name,active(prior)?.name);
  const weather = (s:Battle) => s.weather.type + (s.weather.isPermanent ? " · Permanent" : " · " + s.weather.turnsRemaining + " rounds");
  add("Encounter","Weather",weather(now),weather(prior));
  for (const key of ["combatants","noncombatants"] as const) {
    if (!same(now[key].map(m=>m.uid),prior[key].map(m=>m.uid)))
      add("Encounter",key === "combatants" ? "Initiative" : "Reserves",now[key].map(m=>m.name),prior[key].map(m=>m.name));
  }
  const a = members(now), b = members(prior);
  for (const id of new Set([...a.keys(),...b.keys()])) {
    const x = a.get(id), y = b.get(id);
    const group = (x ?? y)!.mon.name;
    add(group,"Position",x?.place ?? "Outside roster",y?.place ?? "Outside roster");
    add(group,"Acted",x?.acted ?? false,y?.acted ?? false);
    if (!x || !y || x.mon === y.mon) continue;
    for (const key of new Set([...Object.keys(x.mon),...Object.keys(y.mon)])) {
      const left = x.mon[key], right = y.mon[key];
      if (same(left,right)) continue;
      if (["stageModifiers","totalStats","baseStats"].includes(key)) {
        const l = (left ?? {}) as Record<string,unknown>, r = (right ?? {}) as Record<string,unknown>;
        const stage = key === "stageModifiers";
        for (const stat of new Set([...Object.keys(l),...Object.keys(r)]))
          add(group,label(stat)+(stage?" stage":""),l[stat] ?? (stage?0:null),r[stat] ?? (stage?0:null));
      } else if (key === "trainerId") {
        add(group,"Trainer",left && trainerName(String(left)),right && trainerName(String(right)));
      } else {
        add(group,key === "secondaryStatuses" ? "Volatile statuses" : label(key),left,right);
      }
    }
  }
  if (now.historyEntries !== prior.historyEntries) {
    const oldIds = new Set(prior.historyEntries.map(e=>e.id));
    for (const e of now.historyEntries.filter(e=>!oldIds.has(e.id)))
      add("History","Entry",[e.title,...e.lines].join("\n"),"Removed");
  }
  return changes;
}
