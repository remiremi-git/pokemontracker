"use client";

import {useContext, type ReactNode} from "react";
import {ReferenceNavigation} from "./ReferenceNavigation";
import {resolveStatusName} from "@/lib/referenceStatus";

function sourceUrl(raw: string) {
  const url = raw.trim();
  if (/^https?:\/\//i.test(url)) return url;
  // Notion also supplies relative page links in rich text.
  if (/^\/[a-f0-9]{32}(?:[#?].*)?$/i.test(url)) return "https://www.notion.so" + url;
  return undefined;
}

export function ReferenceText({value}: {value?:unknown}) {
  const open = useContext(ReferenceNavigation);
  const fragmentText = (fragment: any): string => {
    if (typeof fragment === "string") return fragment;
    const text = fragment?.plain_text ?? fragment?.text?.content ?? "";
    const link = fragment?.href ?? fragment?.text?.link?.url;
    return link ? "["+text+"]("+link+")" : text;
  };
  const text = Array.isArray(value) ? value.map(fragmentText).join("") : fragmentText(value);
  if (!text) return null;
  return <div className="reference-text">{text.split("\n").map((line,index)=>{
    const parts: ReactNode[] = [];
    let position = 0;
    for (const match of line.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)) {
      const [whole,label,raw] = match;
      const start = match.index;
      const status = resolveStatusName(label);
      const url = sourceUrl(raw);
      parts.push(line.slice(position,start));
      parts.push(status && open
        ? <button key={start} type="button" className="reference-link" onClick={()=>open({kind:"status",name:status,source:url})}>{label}</button>
        : url ? <a key={start} href={url} target="_blank" rel="noreferrer">{label}</a> : label);
      position = start + whole.length;
    }
    parts.push(line.slice(position));
    return <p key={index}>{parts}</p>;
  })}</div>;
}
