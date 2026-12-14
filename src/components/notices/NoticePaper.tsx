import { Fragment, cloneElement, isValidElement } from "react";
import { GEN_FIXED, GEN_WORK, LETTER_NO, TXT, placeList, signerLines, thaiDate, thaiDateBE, thaiDateFull, thaiRange, lineWork, LETTER_GAP, thaiTokens, addProtectedWords } from "@/lib/notice";
import type { GeneralData, LineData, NoticeKind } from "@/lib/notice";

/**
 * กระดาษ A4 ของประกาศ/หนังสือ จัดหน้าตามไฟล์ Word ทุกระยะ (ขอบกระดาษ ย่อหน้า ระยะห่าง ตำแหน่งแท็บ ขนาดโลโก้)
 * ใช้ทั้งตัวอย่างในหน้าจอและพิมพ์/PDF  hl = ไฮไลต์สีเหลืองช่องที่เปลี่ยนตามงาน (ปิดไว้ = เหมือนเอกสารจริง)
 */
type Props = { kind: NoticeKind; data: GeneralData | LineData; hl?: boolean };

const sp = (n: number) => " ".repeat(n);

/** ตัดบรรทัดไทยตามขอบเขตคำ (กันเบราว์เซอร์ตัดกลางคำ เช่น "ผลก|ระทบ") */
const RANGE_RE = /(\d{1,2}[.:]\d{2}\u00a0–\u00a0\d{1,2}[.:]\d{2}\u00a0น\.)/;
function words(s: string): React.ReactNode {
  if (!/[\u0E00-\u0E7F]/.test(s)) return s;
  const out: React.ReactNode[] = []; let prev = false; let k = 0;
  s.split(RANGE_RE).forEach((chunk, ci) => {
    if (ci % 2 === 1) { out.push(<span key={`r${k++}`} className="np-w">{chunk}</span>); prev = false; return; } // ช่วงเวลา "09.00 – 17.00 น." ห้ามตัดบรรทัด
    for (const g of thaiTokens(chunk)) {
      if (g.word) { if (prev) out.push(<wbr key={`b${k++}`} />); out.push(<span key={`w${k++}`} className="np-w">{g.t}</span>); prev = true; }
      else { out.push(g.t); prev = false; }
    }
  });
  return out;
}
function deep(n: React.ReactNode): React.ReactNode {
  if (typeof n === "string") return words(n);
  if (Array.isArray(n)) return n.map((c, i) => <Fragment key={i}>{deep(c)}</Fragment>);
  if (isValidElement(n)) {
    const ch = (n.props as { children?: React.ReactNode }).children;
    return ch === undefined || n.type === "img" ? n : cloneElement(n, undefined, deep(ch));
  }
  return n;
}

function Hl({ on, children }: { on?: boolean; children: React.ReactNode }) {
  return on ? <span className="np-hl">{children}</span> : <>{children}</>;
}

function Signature({ s, hl, spaced = true }: { s: { name: string; position: string }; hl?: boolean; spaced?: boolean }) {
  const l = signerLines(s, spaced);
  return (
    <div className="np-sign">
      <p><Hl on={hl}>{l.name}</Hl></p>
      {l.position.map((p, i) => <p key={i}><Hl on={hl}>{p}</Hl></p>)}
    </div>
  );
}

export function NoticePaper(props: Props) { return <>{deep(NoticeInner(props))}</>; }

function NoticeInner({ kind, data, hl }: Props) {
  /* eslint-disable-next-line @next/next/no-img-element */
  const logo = (center: boolean) => <img className={`np-logo${center ? " np-logo-c" : ""}`} src={center ? "/notice-logo-bw.jpg" : "/notice-logo.png"} alt="การไฟฟ้าส่วนภูมิภาค" width={130} height={109} />;
  const foot = <div className="np-foot">{TXT.footer.map((t, i) => <div key={i}>{t}</div>)}</div>;

  if (kind === "general") {
    const d = data as GeneralData;
    return (
      <div className="notice-paper np-general" data-kind="general">
        {logo(true)}
        <p className="np-c np-b np-0">{TXT.genTitle}</p>
        <p className="np-c np-b np-0">เรื่อง{sp(4)}{TXT.subject}</p>
        <p className="np-c np-b np-16">................................</p>
        <p className="np-j np-ind np-8">{TXT.genIntroA}<Hl on={hl}>{d.work?.replace(/\s*\n\s*/g, " ").trim() || GEN_WORK}</Hl>{" "}<span className={hl ? "np-fx" : undefined}>{GEN_FIXED}</span>{" บริเวณ"}<Hl on={hl}>{d.area.trim() || "........"}</Hl>{TXT.genIntroB}</p>
        {d.periods.map((p, i) => {
          const items = placeList(p.places);
          const list = items.length ? items : ["........"];
          return (
            <div key={i}>
              <p className="np-j np-b np-0 np-pre8 np-u"><Hl on={hl}>{thaiDateFull(p.date)} ช่วงที่ดับไฟเวลา {thaiRange(p.start, p.end)}</Hl></p>
              <p className="np-b np-16">{TXT.genAreaHead}</p>
              <div className={p.cols === 2 && list.length > 1 ? "np-cols2" : undefined}>
                {list.map((it, j) => (
                  <p key={j} className={`np-item ${j === list.length - 1 ? "np-8" : "np-0"}`}>-{sp(3)}<Hl on={hl}>{it}</Hl></p>
                ))}
              </div>
            </div>
          );
        })}
        <p className="np-j np-ind np-8">{TXT.genBody}</p>
        <p className="np-j np-ind np-8">{TXT.genEnd}</p>
        <p className="np-date np-0">ประกาศ ณ วันที่ {"\u00a0"}<Hl on={hl}>{thaiDateBE(d.announceDate)}</Hl></p>
        {Signature({ s: d.signer, hl })}
        {foot}
      </div>
    );
  }

  const d = data as LineData;
  return (
    <div className="notice-paper np-line" data-kind="line">
      {logo(false)}
      <div className="np-addr">
        <div>ที่{sp(2)}{LETTER_NO}</div><div>{TXT.letterAddr[0]}</div>
        <div /><div>{TXT.letterAddr[1]}</div>
        <div /><div>{TXT.letterAddr[2]}</div>
      </div>
      <p className="np-c np-date2"><Hl on={hl}>{thaiDate(d.letterDate)}</Hl></p>
      <p className="np-8 np-0b">เรื่อง{sp(4)}{TXT.letterSubject}</p>
      <p className="np-16"><span className="np-tab">เรียน</span><Hl on={hl}>{d.to.trim() || "........"}</Hl></p>
      <p className="np-j np-ind np-4 np-ws">{TXT.letterLead}จะทำการ<Hl on={hl}>{lineWork(d)}</Hl><b> <Hl on={hl}>ใน{thaiDateFull(d.date, false)}{sp(LETTER_GAP)}ตั้งแต่เวลา {thaiRange(d.start, d.end, false)}</Hl></b> ซึ่งจะมีผลกระทบต่อ <b>ผู้ใช้ไฟฟ้าในพื้นที่ <Hl on={hl}>{d.affected.trim()}</Hl></b></p>
      <p className="np-j np-ind np-16 np-ws">{TXT.letterBody}</p>
      <p className="np-ind np-16">{TXT.letterEnd}</p>
      <p className="np-c np-pre8 np-0">{TXT.letterRegards}</p>
      {Signature({ s: d.signer, hl, spaced: true })}
      {foot}
    </div>
  );
}

export { addProtectedWords };
